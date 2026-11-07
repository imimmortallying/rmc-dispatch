/** Types generated for queries found in "src/modules/trips/sql/acquire-loading-queue-lock.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

/** 'AcquireLoadingQueueLock' parameters type */
export type IAcquireLoadingQueueLockParams = void;

/** 'AcquireLoadingQueueLock' return type */
export interface IAcquireLoadingQueueLockResult {
  pg_advisory_xact_lock: undefined | null;
}

/** 'AcquireLoadingQueueLock' query type */
export interface IAcquireLoadingQueueLockQuery {
  params: IAcquireLoadingQueueLockParams;
  result: IAcquireLoadingQueueLockResult;
}

const acquireLoadingQueueLockIR: any = {"usedParamSet":{},"params":[],"statement":"SELECT pg_advisory_xact_lock(72401, 1)"};

/**
 * Query generated from SQL:
 * ```
 * SELECT pg_advisory_xact_lock(72401, 1)
 * ```
 */
export const acquireLoadingQueueLock = new PreparedQuery<IAcquireLoadingQueueLockParams,IAcquireLoadingQueueLockResult>(acquireLoadingQueueLockIR);


