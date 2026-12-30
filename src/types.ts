/** schemas/*.schema.json に対応する型。スキーマを変えたら、ここも合わせて直す。 */

export type PageRole = "cover" | "agenda" | "section" | "content" | "closing";
export type Approval = "draft" | "approved";

export interface Relation {
  page: string;
  type: "leads_to" | "details" | "supports" | "contrasts";
  note?: string;
}

export interface OutlinePage {
  id: string;
  role: PageRole;
  title: string;
  message: string;
  summary: string;
  key_points?: string[];
  relations?: Relation[];
  notes?: string;
  selected_draft: string | null;
}

export interface Outline {
  version: 1;
  id: string;
  title: string;
  summary: string;
  audience: string;
  goal: string;
  duration_min?: number;
  tone?: string;
  /** template_set を指定しないときに書く。デッキのテーマは library.ts の deckTheme で決める */
  theme?: string;
  template_set?: string;
  copyright?: string;
  status: Approval;
  open_questions?: string[];
  pages: OutlinePage[];
}

interface VisualBase {
  id: string;
  purpose: string;
  aspect: "landscape" | "square" | "portrait";
  alt: string;
}
export type Visual =
  | (VisualBase & { kind: "diagram" | "illustration"; description: string; labels?: string[]; icons?: string[] })
  | (VisualBase & { kind: "image"; description?: string; src: string });

export interface Visuals {
  version: 1;
  page: string;
  status: Approval;
  decision: string;
  visuals: Visual[];
}

export interface Draft {
  version: 1;
  page: string;
  concept: string;
  template: string;
  options?: Record<string, string>;
  /** 中身はテンプレートごとに違うので、src/slots.ts で検査する */
  slots: Record<string, unknown>;
}

export type SlotDef =
  | { type: "text"; required: boolean; max_chars: number; default_from?: "title" | "message" }
  | { type: "items"; required: boolean; min_items: number; max_items: number; fields: Record<string, SlotDef> }
  | { type: "group"; required: boolean; fields: Record<string, SlotDef> }
  | { type: "visual"; required: boolean; width: number; height: number }
  | { type: "icon"; required: boolean }
  | { type: "table"; required: boolean; max_columns: number; max_rows: number; max_cell_chars: number };

export interface Template {
  version: 1;
  id: string;
  name: string;
  use_when: string;
  avoid_when?: string;
  roles: PageRole[];
  options?: Record<string, { values: string[]; default: string }>;
  slots: Record<string, SlotDef>;
  footer?: Partial<Footer>;
}

export type FooterPosition = "left" | "center" | "right" | "none";
export interface Footer {
  page_number: FooterPosition;
  copyright: FooterPosition;
}

export interface TemplateSet {
  version: 1;
  id: string;
  name: string;
  use_when: string;
  theme: string;
  base: "all" | string[];
}

export interface TemplateExamples {
  version: 1;
  template: string;
  examples: { id: string; name: string; options?: Record<string, string>; slots: Record<string, unknown> }[];
}
