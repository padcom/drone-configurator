// What the contract's values need on this side of the wire.

/**
 * A number that the contract gave as a number or a bigint (64-bit values), as a number.
 *
 * @param value the value
 * @returns the number (the values are microseconds and sizes: far inside 2^53)
 */
export const asNumber = (value: number | bigint): number => Number(value)
