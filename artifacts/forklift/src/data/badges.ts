import { supabase } from "@/lib/supabase";
import { unwrap } from "@/lib/errors";
import { rpc } from "./rpc";

export interface CardLine { type: string; brand: string; attachment: string; power: string; eval_date: string; expires_on: string; buildings: string }
export interface Card {
  card_index: number; card_count: number; card_no: string; building: string; location: string; issued_on: string; expires_on: string; instructor: string | null;
  lines: CardLine[]; building_id: string; client_id: string; client_code: string; group_name: string; card_title: string | null; card_legal_text: string | null;
  logo_path: string | null; max_lines: number;
}
export interface PrintStat { employee_id: string; last_printed: string; times_printed: number }

export const badgesApi = {
  cards: (employee: string) => rpc<Card[]>("badge_cards", { p_employee: employee }),
  issue: (employee: string) => rpc<unknown[]>("issue_badges", { p_employee: employee }),
  prints: async () => unwrap<PrintStat[]>("select v_badge_last_print", await supabase().from("v_badge_last_print").select("employee_id,last_printed,times_printed")),
  employee: async (id: string) => unwrap<{ photo_path: string | null; agencies: { name: string } | null }[]>("select employees",
    (await supabase().from("employees").select("photo_path,agencies(name)").eq("id", id)) as unknown as { data: { photo_path: string | null; agencies: { name: string } | null }[] | null; error: null }),
  signed: async (bucket: string, path: string) => {
    const r = await supabase().storage.from(bucket).createSignedUrl(path, 600);
    return r.error ? null : r.data.signedUrl;
  },
};
