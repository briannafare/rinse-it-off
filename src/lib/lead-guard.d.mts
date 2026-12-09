export declare const MIN_FILL_MS: number;
export declare const STALE_MS: number;
export declare const JUNK_AT: number;
export declare function trap(f: { hp?: string; t?: number }, now?: number): string | null;
export declare function junkReasons(f: { name?: string; email?: string; address?: string; t?: number }, now?: number): string[];
