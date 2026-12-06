import assert from "node:assert/strict";
import { test } from "node:test";
import { observeWalletProvider } from "../app/wallet-provider.ts";

const provider = () => ({ request() {}, on() {}, removeListener() {} });
const announce = (browser, wallet) =>
  browser.dispatchEvent(
    new CustomEvent("eip6963:announceProvider", {
      detail: { info: { rdns: "io.metamask" }, provider: wallet },
    }),
  );

test("discovers MetaMask through EIP-6963 without window.ethereum", () => {
  const browser = new EventTarget();
  const metaMask = provider();
  const seen = [];
  browser.addEventListener("eip6963:requestProvider", () =>
    announce(browser, metaMask),
  );
  const discovery = observeWalletProvider(browser, (wallet) =>
    seen.push(wallet),
  );
  assert.equal(discovery.refresh(), metaMask);
  assert.deepEqual(seen, [metaMask]);
  discovery.stop();
});

test("handles a late announcement and keeps it preferred over the legacy provider", () => {
  const browser = new EventTarget();
  browser.ethereum = provider();
  const metaMask = provider();
  const seen = [];
  const discovery = observeWalletProvider(browser, (wallet) =>
    seen.push(wallet),
  );
  announce(browser, {});
  announce(browser, metaMask);
  assert.equal(discovery.refresh(), metaMask);
  assert.deepEqual(seen, [browser.ethereum, metaMask]);
  discovery.stop();
  announce(browser, provider());
  assert.deepEqual(seen, [browser.ethereum, metaMask]);
});

test("detects delayed legacy injection and selects MetaMask from a provider list", () => {
  const browser = new EventTarget();
  const seen = [];
  const discovery = observeWalletProvider(browser, (wallet) =>
    seen.push(wallet),
  );
  assert.equal(discovery.refresh(), undefined);
  const metaMask = { ...provider(), isMetaMask: true };
  browser.ethereum = { ...provider(), providers: [provider(), metaMask] };
  browser.dispatchEvent(new Event("ethereum#initialized"));
  assert.deepEqual(seen, [metaMask]);
  discovery.stop();
});
