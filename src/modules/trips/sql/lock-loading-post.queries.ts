/** Types generated for queries found in "src/modules/trips/sql/lock-loading-post.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

/** 'LockLoadingPost' parameters type */
export type ILockLoadingPostParams = void;

/** 'LockLoadingPost' return type */
export interface ILockLoadingPostResult {
  pg_advisory_xact_lock: undefined | null;
}

/** 'LockLoadingPost' query type */
export interface ILockLoadingPostQuery {
  params: ILockLoadingPostParams;
  result: ILockLoadingPostResult;
}

const lockLoadingPostIR: any = {"usedParamSet":{},"params":[],"statement":"SELECT pg_advisory_xact_lock(72401, 1)"};

/**
 * Query generated from SQL:
 * ```
 * SELECT pg_advisory_xact_lock(72401, 1)
 * ```
 */
export const lockLoadingPost = new PreparedQuery<ILockLoadingPostParams,ILockLoadingPostResult>(lockLoadingPostIR);


