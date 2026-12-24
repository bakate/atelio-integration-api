import { useI18n } from "vue-i18n";
import type { Member, Role } from "../entry-point/v2.ts";

export const ROLE_NAMES = {
  operator: "members.roles.operator",
  team_lead: "members.roles.teamLead",
} as const satisfies Record<Role, string>;

export const useMemberDescription = () => {
  const { t } = useI18n();
  return ({ name, role, branch }: Member): string =>
    t("members.member", {
      name,
      role: t(ROLE_NAMES[role]),
      branch: branch.name,
    });
};
