import type { EIP1193Provider } from "viem";

type InjectedProvider = EIP1193Provider & { isMetaMask?: boolean };
type WalletWindow = Pick<
  Window,
  "addEventListener" | "removeEventListener" | "dispatchEvent"
> & {
  ethereum?: InjectedProvider & { providers?: InjectedProvider[] };
};

function isProvider(value: unknown): value is EIP1193Provider {
  if (!value || typeof value !== "object") return false;
  const provider = value as Partial<EIP1193Provider>;
  return (
    typeof provider.request === "function" &&
    typeof provider.on === "function" &&
    typeof provider.removeListener === "function"
  );
}

export function observeWalletProvider(
  browser: WalletWindow,
  onProvider: (provider: EIP1193Provider) => void,
) {
  let announced: EIP1193Provider | undefined;
  let previous: EIP1193Provider | undefined;

  function notify() {
    const injected = browser.ethereum;
    const metaMask = injected?.providers?.find(
      (provider) => isProvider(provider) && provider.isMetaMask,
    );
    const provider =
      announced ?? metaMask ?? (isProvider(injected) ? injected : undefined);
    if (provider && provider !== previous) {
      previous = provider;
      onProvider(provider);
    }
    return provider;
  }

  function announce(event: Event) {
    const detail = (
      event as CustomEvent<{ info?: { rdns?: string }; provider?: unknown }>
    ).detail;
    if (detail?.info?.rdns === "io.metamask" && isProvider(detail.provider)) {
      announced = detail.provider;
      notify();
    }
  }

  function refresh() {
    browser.dispatchEvent(new Event("eip6963:requestProvider"));
    return notify();
  }

  browser.addEventListener("eip6963:announceProvider", announce);
  browser.addEventListener("ethereum#initialized", notify);
  refresh();

  return {
    refresh,
    stop() {
      browser.removeEventListener("eip6963:announceProvider", announce);
      browser.removeEventListener("ethereum#initialized", notify);
    },
  };
}
