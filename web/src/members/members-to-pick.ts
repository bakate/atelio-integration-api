import { z } from "zod";
import { callV2, Member } from "../entry-point/v2.ts";

const MembersToPick = z.object({ data: z.array(Member) });

export type Listing = Readonly<
  { outcome: "listed"; members: ReadonlyArray<Member> } | { outcome: "failed" }
>;

export const listMembersToPick = async (): Promise<Listing> => {
  const answer = await callV2({ path: "/v2/members", schema: MembersToPick });
  return answer.outcome === "answered"
    ? { outcome: "listed", members: answer.body.data }
    : { outcome: "failed" };
};
