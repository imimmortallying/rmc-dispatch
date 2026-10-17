export const POSITIVE_BIGINT_FORMAT_NAME = "positive-bigint";
export const POSITIVE_BIGINT_PATTERN = "^[1-9][0-9]*$";

const MAX_POSTGRES_BIGINT = 2n ** 63n - 1n;
const MAX_POSTGRES_BIGINT_LENGTH = MAX_POSTGRES_BIGINT.toString().length;
const positiveIntegerPattern = new RegExp(POSITIVE_BIGINT_PATTERN);

function isPositiveBigint(value: string): boolean {
    if (value.length > MAX_POSTGRES_BIGINT_LENGTH) return false;
    if (!positiveIntegerPattern.test(value)) return false;

    return BigInt(value) <= MAX_POSTGRES_BIGINT;
}

export const positiveBigintFormat = {
    type: "string",
    validate: isPositiveBigint,
} as const;
