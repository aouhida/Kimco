import { rpc } from "./rpc";

export const badgesApi = {
  cards: (employee: string) => rpc<unknown[]>("badge_cards", { p_employee: employee }),
  issue: (employee: string) => rpc<unknown[]>("issue_badges", { p_employee: employee }),
};
