/** Types generated for queries found in "src/modules/trips/sql/select-pour-job-by-id.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'SelectPourJobById' parameters type */
export interface ISelectPourJobByIdParams {
  pourJobId: NumberOrString;
}

/** 'SelectPourJobById' return type */
export interface ISelectPourJobByIdResult {
  id: string;
  status: string;
}

/** 'SelectPourJobById' query type */
export interface ISelectPourJobByIdQuery {
  params: ISelectPourJobByIdParams;
  result: ISelectPourJobByIdResult;
}

const selectPourJobByIdIR: any = {"usedParamSet":{"pourJobId":true},"params":[{"name":"pourJobId","required":true,"transform":{"type":"scalar"},"locs":[{"a":52,"b":62}]}],"statement":"SELECT\n    id,\n    status\nFROM pour_jobs\nWHERE id = :pourJobId!\nFOR UPDATE"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     id,
 *     status
 * FROM pour_jobs
 * WHERE id = :pourJobId!
 * FOR UPDATE
 * ```
 */
export const selectPourJobById = new PreparedQuery<ISelectPourJobByIdParams,ISelectPourJobByIdResult>(selectPourJobByIdIR);


