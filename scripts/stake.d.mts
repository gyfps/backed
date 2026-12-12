export interface PoolFees { epoch: number; nextEpoch: number | null; stakeDeposit: number; stakeWithdrawal: number; solDeposit: number; solWithdrawal: number }
export interface ParsedPool { totalLamports: number; poolTokenSupply: number; lastUpdateEpoch?: number; rate: number | null; lastRate: number | null; fees?: PoolFees }
export function parseSplPool(bytes: Uint8Array): ParsedPool;
export function parseMarinade(bytes: Uint8Array): ParsedPool;
export const MARINADE_STATE: string;
export const MARINADE_PRICE_OFFSET: number;
export function parseLstList(toml: string): { mint: string; symbol: string; name: string; logo_uri?: string; decimals: number; pool: { program: string; pool?: string; vote_account?: string } }[];
export function epochApy(rate: number | null, lastRate: number | null, epochsPerYear: number): number | null;
