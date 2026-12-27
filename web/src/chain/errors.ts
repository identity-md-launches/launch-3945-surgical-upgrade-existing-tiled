import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

const KNOWN: Record<string, string> = {
  IncorrectPayment: "The ETH sent does not match the price. Reload the live price and try again.",
  InvalidAddress: "That address cannot be used here. Enter a different one.",
  NothingToWithdraw: "There is nothing to withdraw from this contract.",
  WithdrawalFailed: "The receiving address refused the ETH. Send it to another address instead.",
  InvalidSetIndex: "Choose one of the 43 tile sets.", InvalidPolygon: "This outline crosses or touches itself. Change the shape and try again.",
  InvalidPoses: "Use 1 to 128 tiles.", InvalidPrototype: "These tile outlines do not fit the contract's limits.", InvalidTheme: "This theme is outside the contract's limits. Reduce its palettes or colour steps.",
  LevelSetMismatch: "The plane uses a different tile set from that level.", NotTokenOwner: "Only the current holder can list this plane.", InvalidPrice: "Enter a price above zero.",
  NotListed: "This plane is no longer for sale.", StaleListing: "The listing changed. Check the new price before buying.", NotSeller: "Only the seller can cancel this listing.",
  EscrowTransferOnly: "Planes enter and leave the sale contract only by listing, buying or cancelling.", BoostTooSmall: "Boost with at least 0.002 ETH.",
  ERC721NonexistentToken: "That token does not exist.", ERC721InvalidReceiver: "The receiving wallet cannot hold NFTs. Choose another address.", ERC721InsufficientApproval: "This wallet does not control that token.",
  ERC20InsufficientBalance: "The token balance is too low.", ERC20InsufficientAllowance: "The token approval is too low. Approve again.",
};
export const isRejection = (e: unknown) => (e instanceof BaseError && !!e.walk((x) => x instanceof UserRejectedRequestError)) || (e as { code?: number })?.code === 4001;
export function explain(e: unknown): string {
  if (isRejection(e)) return "You declined the request in your wallet. Nothing was sent.";
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = r?.data?.errorName;
    if (name && KNOWN[name]) return KNOWN[name]!;
    if (/insufficient funds|exceeds the balance|exceeds balance/i.test(e.message)) return "This wallet does not hold enough ETH for the amount and the network fee.";
    if (/V4TooLittleReceived/.test(e.message) || r?.signature === "0x8b063d73") return "The price moved past your slippage limit. Refresh the quote or allow more slippage.";
    if (name) return `The contract refused this call (${name}).`;
    if (r?.reason) return `The contract refused this call: ${r.reason}`;
    if (r?.signature) return `The contract refused this call (error ${r.signature}).`;
    if (/HTTP request failed|timed out|fetch failed|Failed to fetch/i.test(e.message)) return "The public RPC did not answer. Check your connection and try again.";
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : "The request failed. Try again.";
}
