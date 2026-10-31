/** Types generated for queries found in "src/modules/trips/sql/select-pour-job-for-assignment.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'SelectPourJobForAssignment' parameters type */
export interface ISelectPourJobForAssignmentParams {
  tripId: NumberOrString;
}

/** 'SelectPourJobForAssignment' return type */
export interface ISelectPourJobForAssignmentResult {
  id: string;
  status: string;
}

/** 'SelectPourJobForAssignment' query type */
export interface ISelectPourJobForAssignmentQuery {
  params: ISelectPourJobForAssignmentParams;
  result: ISelectPourJobForAssignmentResult;
}

const selectPourJobForAssignmentIR: any = {"usedParamSet":{"tripId":true},"params":[{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":123,"b":130}]}],"statement":"SELECT\n    id,\n    status\nFROM pour_jobs\nWHERE\n    id = (\n        SELECT pour_job_id\n        FROM trips\n        WHERE id = :tripId!\n    )\nFOR UPDATE"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     id,
 *     status
 * FROM pour_jobs
 * WHERE
 *     id = (
 *         SELECT pour_job_id
 *         FROM trips
 *         WHERE id = :tripId!
 *     )
 * FOR UPDATE
 * ```
 */
export const selectPourJobForAssignment = new PreparedQuery<ISelectPourJobForAssignmentParams,ISelectPourJobForAssignmentResult>(selectPourJobForAssignmentIR);


