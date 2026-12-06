// SPDX-License-Identifier: MIT
pragma solidity 0.8.33;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract TraceLedger is AccessControl {
    bytes32 public constant MANUFACTURER_ROLE = keccak256("MANUFACTURER_ROLE");
    bytes32 public constant DISTRIBUTOR_ROLE = keccak256("DISTRIBUTOR_ROLE");
    bytes32 public constant RETAILER_ROLE = keccak256("RETAILER_ROLE");
    bytes32 public constant COURIER_ROLE = keccak256("COURIER_ROLE");

    enum Stage { Manufactured, ReadyForDispatch, InDistribution, AtRetail, OutForDelivery, Delivered }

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

    constructor() {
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
        products[id] = Product(labelId, name, batch, msg.sender, Stage.Manufactured, false, 0);
        emit ProductRegistered(id, msg.sender, labelId, name, batch);
    }

    function trackProduct(bytes32 id) external view returns (Product memory product, Offer memory offer) {
        return (_product(id), offers[id]);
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
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (evidenceHash == bytes32(0)) revert EvidenceRequired();
        if (offers[id].number != 0) {
            if (block.timestamp < offers[id].deadline) revert PendingHandoff();
            _removeExpiredOffer(id, offers[id].number);
        }
        uint64 number = ++product.lastOfferId;
        offers[id] = Offer(recipient, deadline, number, evidenceHash);
        emit HandoffOffered(id, msg.sender, number, recipient, deadline, evidenceHash);
    }

    function acceptCustody(bytes32 id, uint64 number) external {
        (Product storage product, Offer storage offer) = _respondToOffer(id, number);
        (, , Stage nextStage) = _handoffRoles(product.stage);
        address previousCustodian = product.custodian;
        product.custodian = offer.recipient;
        product.stage = nextStage;
        delete offers[id];
        emit HandoffAccepted(id, msg.sender, number, previousCustodian, nextStage);
    }

    function rejectCustody(bytes32 id, uint64 number, string calldata reason) external {
        (Product storage product, ) = _respondToOffer(id, number);
        _validateText(reason, 160);
        product.disputed = true;
        delete offers[id];
        emit HandoffRejected(id, msg.sender, number, reason);
    }

    function resolveDispute(bytes32 id, string calldata note) external {
        Product storage product = _custody(id);
        if (!product.disputed) revert NoDispute();
        (bytes32 senderRole, , ) = _handoffRoles(product.stage);
        _checkRole(senderRole);
        _validateText(note, 160);
        product.disputed = false;
        emit DisputeResolved(id, msg.sender, note);
    }

    function cancelCustody(bytes32 id, uint64 number) external {
        _custody(id);
        if (block.timestamp >= _offer(id, number).deadline) revert HandoffExpired();
        delete offers[id];
        emit HandoffCancelled(id, msg.sender, number);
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
        (bytes32 senderRole, bytes32 recipientRole, ) = _handoffRoles(product.stage);
        _checkRole(senderRole, product.custodian);
        _checkRole(recipientRole);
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

    function _removeExpiredOffer(bytes32 id, uint64 number) private {
        delete offers[id];
        emit HandoffExpiredRecorded(id, msg.sender, number);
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
