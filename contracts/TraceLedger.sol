// SPDX-License-Identifier: MIT
pragma solidity 0.8.33;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract TraceLedger is AccessControl {
    bytes32 public constant MANUFACTURER_ROLE = keccak256("MANUFACTURER_ROLE");
    bytes32 public constant DISTRIBUTOR_ROLE = keccak256("DISTRIBUTOR_ROLE");
    bytes32 public constant RETAILER_ROLE = keccak256("RETAILER_ROLE");
    bytes32 public constant COURIER_ROLE = keccak256("COURIER_ROLE");

    enum Stage { Manufactured, ReadyForDispatch, InDistribution, AtRetail, OutForDelivery, Delivered, Returned }

    struct Product {
        string labelId;
        string name;
        string batch;
        address custodian;
        Stage stage;
        bool disputed;
        uint64 lastOfferId;
    }

    struct Offer {
        address recipient;
        uint64 deadline;
        uint64 number;
        bytes32 evidenceHash;
    }

    mapping(bytes32 => Product) private products;
    mapping(bytes32 => Offer) private offers;
    mapping(bytes32 => address) private manufacturers;
    mapping(bytes32 => bool) private returnOffers;
    address private immutable previousLedger;

    error UnknownProduct();
    error DuplicateProduct();
    error InvalidText();
    error InvalidLabel();
    error WrongStage();
    error NotCustodian();
    error InvalidRecipient();
    error InvalidDeadline();
    error EvidenceRequired();
    error PendingHandoff();
    error HandoffChanged();
    error HandoffExpired();
    error HandoffActive();
    error ProductDisputed();
    error NoDispute();

    event ProductRegistered(bytes32 indexed id, address indexed actor, string labelId, string name, string batch);
    event StatusUpdated(bytes32 indexed id, address indexed actor, Stage stage);
    event HandoffOffered(bytes32 indexed id, address indexed actor, uint64 number, address recipient, uint64 deadline, bytes32 evidenceHash);
    event HandoffAccepted(bytes32 indexed id, address indexed actor, uint64 number, address previousCustodian, Stage stage);
    event HandoffRejected(bytes32 indexed id, address indexed actor, uint64 number, string reason);
    event HandoffCancelled(bytes32 indexed id, address indexed actor, uint64 number);
    event HandoffExpiredRecorded(bytes32 indexed id, address indexed actor, uint64 number);
    event DisputeResolved(bytes32 indexed id, address indexed actor, string note);
    event ReturnOffered(bytes32 indexed id, address indexed actor, uint64 number, address recipient, uint64 deadline, bytes32 evidenceHash, string reason);
    event ReturnAccepted(bytes32 indexed id, address indexed actor, uint64 number, address previousCustodian);
    event ReturnRejected(bytes32 indexed id, address indexed actor, uint64 number, string reason);
    event ReturnCancelled(bytes32 indexed id, address indexed actor, uint64 number);
    event ReturnExpired(bytes32 indexed id, address indexed actor, uint64 number);

    constructor(address previousLedgerAddress) {
        previousLedger = previousLedgerAddress;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    function registerProduct(string calldata labelId, string calldata name, string calldata batch)
        external onlyRole(MANUFACTURER_ROLE)
    {
        bytes calldata label = bytes(labelId);
        if (label.length < 3 || label.length > 24) revert InvalidLabel();
        for (uint256 i; i < label.length; ++i) {
            bytes1 character = label[i];
            if (!(character >= 0x41 && character <= 0x5a) &&
                !(character >= 0x30 && character <= 0x39) && character != 0x2d) revert InvalidLabel();
        }
        _validateText(name, 80);
        _validateText(batch, 40);
        bytes32 id = keccak256(label);
        if (products[id].custodian != address(0)) revert DuplicateProduct();
        if (previousLedger != address(0)) {
            (bool alreadyRegistered, ) = previousLedger.staticcall(abi.encodeCall(this.trackProduct, (id)));
            if (alreadyRegistered) revert DuplicateProduct();
        }
        products[id] = Product(labelId, name, batch, msg.sender, Stage.Manufactured, false, 0);
        manufacturers[id] = msg.sender;
        emit ProductRegistered(id, msg.sender, labelId, name, batch);
    }

    function trackProduct(bytes32 id) external view returns (Product memory product, Offer memory offer) {
        return (_product(id), offers[id]);
    }

    function trackReturn(bytes32 id) external view returns (address manufacturer, bool returnPending) {
        _product(id);
        return (manufacturers[id], returnOffers[id]);
    }

    function updateStatus(bytes32 id, Stage nextStage) external {
        Product storage product = _custody(id);
        if (product.disputed) revert ProductDisputed();
        if (product.stage == Stage.Manufactured && nextStage == Stage.ReadyForDispatch) {
            _checkRole(MANUFACTURER_ROLE);
        } else if (product.stage == Stage.OutForDelivery && nextStage == Stage.Delivered) {
            _checkRole(COURIER_ROLE);
        } else {
            revert WrongStage();
        }
        product.stage = nextStage;
        emit StatusUpdated(id, msg.sender, nextStage);
    }

    function transferCustody(bytes32 id, address recipient, uint64 deadline, bytes32 evidenceHash) external {
        Product storage product = _custody(id);
        if (product.disputed) revert ProductDisputed();
        (bytes32 senderRole, bytes32 recipientRole, ) = _handoffRoles(product.stage);
        _checkRole(senderRole);
        if (recipient == address(0) || recipient == msg.sender || !hasRole(recipientRole, recipient)) revert InvalidRecipient();
        uint64 number = _storeOffer(id, product, recipient, deadline, evidenceHash);
        emit HandoffOffered(id, msg.sender, number, recipient, deadline, evidenceHash);
    }

    function offerReturn(bytes32 id, uint64 deadline, bytes32 evidenceHash, string calldata reason) external {
        Product storage product = _custody(id);
        if (product.stage != Stage.InDistribution && product.stage != Stage.AtRetail && product.stage != Stage.OutForDelivery) revert WrongStage();
        _checkRole(_custodianRole(product.stage));
        address manufacturer = manufacturers[id];
        if (manufacturer == msg.sender || !hasRole(MANUFACTURER_ROLE, manufacturer)) revert InvalidRecipient();
        _validateText(reason, 160);
        uint64 number = _storeOffer(id, product, manufacturer, deadline, evidenceHash);
        product.disputed = true;
        returnOffers[id] = true;
        emit ReturnOffered(id, msg.sender, number, manufacturer, deadline, evidenceHash, reason);
    }

    function _storeOffer(bytes32 id, Product storage product, address recipient, uint64 deadline, bytes32 evidenceHash)
        private returns (uint64 number)
    {
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (evidenceHash == bytes32(0)) revert EvidenceRequired();
        _clearExpiredOffer(id);
        number = ++product.lastOfferId;
        offers[id] = Offer(recipient, deadline, number, evidenceHash);
    }

    function acceptCustody(bytes32 id, uint64 number) external {
        (Product storage product, Offer storage offer) = _respondToOffer(id, number);
        address previousCustodian = product.custodian;
        product.custodian = offer.recipient;
        if (_deleteOffer(id)) {
            product.stage = Stage.Returned;
            product.disputed = false;
            emit ReturnAccepted(id, msg.sender, number, previousCustodian);
        } else {
            (, , Stage nextStage) = _handoffRoles(product.stage);
            product.stage = nextStage;
            emit HandoffAccepted(id, msg.sender, number, previousCustodian, nextStage);
        }
    }

    function rejectCustody(bytes32 id, uint64 number, string calldata reason) external {
        (Product storage product, ) = _respondToOffer(id, number);
        _validateText(reason, 160);
        product.disputed = true;
        if (_deleteOffer(id)) emit ReturnRejected(id, msg.sender, number, reason);
        else emit HandoffRejected(id, msg.sender, number, reason);
    }

    function resolveDispute(bytes32 id, string calldata note) external {
        Product storage product = _custody(id);
        if (!product.disputed) revert NoDispute();
        _checkRole(_custodianRole(product.stage));
        _validateText(note, 160);
        _clearExpiredOffer(id);
        product.disputed = false;
        emit DisputeResolved(id, msg.sender, note);
    }

    function cancelCustody(bytes32 id, uint64 number) external {
        _custody(id);
        if (block.timestamp >= _offer(id, number).deadline) revert HandoffExpired();
        if (_deleteOffer(id)) emit ReturnCancelled(id, msg.sender, number);
        else emit HandoffCancelled(id, msg.sender, number);
    }

    function expireCustody(bytes32 id, uint64 number) external {
        if (block.timestamp < _offer(id, number).deadline) revert HandoffActive();
        _removeExpiredOffer(id, number);
    }

    function _respondToOffer(bytes32 id, uint64 number)
        private view returns (Product storage product, Offer storage offer)
    {
        product = _product(id);
        offer = _offer(id, number);
        if (offer.recipient != msg.sender) revert InvalidRecipient();
        if (block.timestamp >= offer.deadline) revert HandoffExpired();
        _checkRole(_custodianRole(product.stage), product.custodian);
        if (returnOffers[id]) {
            _checkRole(MANUFACTURER_ROLE);
        } else {
            (, bytes32 recipientRole, ) = _handoffRoles(product.stage);
            _checkRole(recipientRole);
        }
    }

    function _product(bytes32 id) private view returns (Product storage product) {
        product = products[id];
        if (product.custodian == address(0)) revert UnknownProduct();
    }

    function _custody(bytes32 id) private view returns (Product storage product) {
        product = _product(id);
        if (product.custodian != msg.sender) revert NotCustodian();
    }

    function _offer(bytes32 id, uint64 number) private view returns (Offer storage offer) {
        offer = offers[id];
        if (number == 0 || number != offer.number) revert HandoffChanged();
    }

    function _deleteOffer(bytes32 id) private returns (bool isReturn) {
        isReturn = returnOffers[id];
        delete offers[id];
        delete returnOffers[id];
    }

    function _clearExpiredOffer(bytes32 id) private {
        Offer storage offer = offers[id];
        if (offer.number == 0) return;
        if (block.timestamp < offer.deadline) revert PendingHandoff();
        _removeExpiredOffer(id, offer.number);
    }

    function _removeExpiredOffer(bytes32 id, uint64 number) private {
        if (_deleteOffer(id)) emit ReturnExpired(id, msg.sender, number);
        else emit HandoffExpiredRecorded(id, msg.sender, number);
    }

    function _custodianRole(Stage stage) private pure returns (bytes32) {
        if (stage == Stage.OutForDelivery) return COURIER_ROLE;
        (bytes32 senderRole, , ) = _handoffRoles(stage);
        return senderRole;
    }

    function _handoffRoles(Stage stage) private pure returns (bytes32, bytes32, Stage) {
        if (stage == Stage.ReadyForDispatch) return (MANUFACTURER_ROLE, DISTRIBUTOR_ROLE, Stage.InDistribution);
        if (stage == Stage.InDistribution) return (DISTRIBUTOR_ROLE, RETAILER_ROLE, Stage.AtRetail);
        if (stage == Stage.AtRetail) return (RETAILER_ROLE, COURIER_ROLE, Stage.OutForDelivery);
        revert WrongStage();
    }

    function _validateText(string calldata value, uint256 maximum) private pure {
        if (bytes(value).length == 0 || bytes(value).length > maximum) revert InvalidText();
    }
}
