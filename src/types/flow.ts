// Flow — production pipelines on a canvas (migration 20261103090000_flow_module).
// One interface per table, as in database.ts.

export type FlowKind = 'po' | 'cutting' | 'jobwork' | 'stitching' | 'qc' | 'packing' | 'stock' | 'other';
export type FlowStepStatus = 'planned' | 'active' | 'done' | 'blocked';
export type FlowPipelineStatus = 'planning' | 'running' | 'done' | 'cancelled';

export interface FlowPipeline {
  id: string;
  flow_number: number;
  title: string;
  sku: string | null;
  pieces: number | null;
  sizes: string | null;
  costing_product_id: string | null;
  status: FlowPipelineStatus;
  due_date: string | null;
  notes: string | null;
  /** Admin's work order for the floor (1 = first); null = by due date, then pipeline number. */
  work_rank: number | null;
  /** When cutting started on this pipeline. From then on its place in the floor's order is fixed (owner, 8 Dec 2026);
   *  the database keeps it, the app only reads it. */
  cut_started_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** One of several people on a step, with their share of the pieces. */
export interface FlowPerson { name: string; planned: number | null; done: number; /** The size this person is given (a design with sizes). */ size?: string | null; /** The piece of the set this person makes (LEHENGA); empty = the whole set. */ component?: string | null }

export interface FlowStep {
  id: string;
  pipeline_id: string;
  kind: FlowKind;
  title: string;
  assignee: string | null;
  /** Several people on this step (empty = the single `assignee`). assignee and qty_done are kept in step with it. */
  people: FlowPerson[];
  /** QC: the pieces one set is made of, in capitals (LEHENGA, BLOUSE, DUPATTA). */
  components: string[];
  po_id: string | null;
  jobwork_order_id: string | null;
  qty_planned: number | null;
  qty_done: number;
  unit: string | null;
  status: FlowStepStatus;
  due_date: string | null;
  notes: string | null;
  /** Why a floor person marked the step Stuck (migration 20261208140000_flow_floor); all null once it leaves Stuck. */
  stuck_reason: string | null;
  stuck_note: string | null;
  stuck_by: string | null;
  stuck_at: string | null;
  x: number;
  y: number;
  created_at: string;
  updated_at: string;
}

export interface FlowEdge {
  id: string;
  pipeline_id: string;
  from_step: string;
  to_step: string;
  label: string | null;
  created_at: string;
}

export interface FlowAttachment {
  id: string;
  pipeline_id: string;
  step_id: string | null;
  path: string;
  name: string;
  type: string | null;
  size: number | null;
  uploaded_by: string | null;
  created_at: string;
}

/** One lot put into ready stock (migration 20261207140000_flow_stock_entries). Added and removed, never edited. */
export interface FlowStockEntry {
  id: string;
  pipeline_id: string;
  step_id: string;
  entry_date: string;
  /** The size of the pieces (capitals); null for a design without sizes. */
  size: string | null;
  qty: number;
  note: string | null;
  /** The floor person who entered it (null when entered on the pipeline screen). */
  entered_by: string | null;
  /** Floor screens: the key of the save that made this row (the pipeline screen does not read it). */
  client_key?: string | null;
  created_by: string | null;
  created_at: string;
}

/** Pieces of one component handed to QC (migration 20261207170000_flow_qc_receipts). Added and removed, never edited. */
export interface FlowQcReceipt {
  id: string;
  pipeline_id: string;
  step_id: string;
  component: string;
  /** Who gave them — the tailor or job worker. */
  giver: string | null;
  /** The size of the pieces (capitals); null for a design or a component without sizes (a dupatta). */
  size: string | null;
  qty: number;
  entry_date: string;
  note: string | null;
  /** The floor person who entered it (null when entered on the pipeline screen). */
  entered_by: string | null;
  /** Floor screens: the key of the save that made this row (the pipeline screen does not read it). */
  client_key?: string | null;
  created_by: string | null;
  created_at: string;
}

// --- flow_people (7 cols) --- the people who use the floor screens (migration 20261208140000_flow_floor)
export type FloorKind = 'tailor' | 'cutting' | 'qc' | 'stock';
export const FLOOR_KINDS: FloorKind[] = ['tailor', 'cutting', 'qc', 'stock'];
export interface FloorPerson {
  id: string;
  /** For a tailor: the name on his cards. */
  name: string;
  kind: FloorKind;
  /** The 10-digit number this person signs in with (the PIN is kept apart, in flow_logins). Null = cannot sign in. */
  phone: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
export type FloorPersonInsert = Pick<FloorPerson, 'name' | 'kind'>;
/** What staff see of a floor sign-in (flow_login_status): its state, never the PIN. */
export interface FloorLoginState { phone: string; blocked: boolean; locked_until: string | null; last_login_at: string | null; pin_set_at: string }

// --- flow_cut_entries (13 cols) --- what the cutting master cut. Added and removed, never edited.
export interface FlowCutEntry {
  id: string;
  pipeline_id: string;
  step_id: string;
  /** The piece, in capitals; null = the whole set. */
  component: string | null;
  size: string | null;
  qty: number;
  entry_date: string;
  note: string | null;
  person_id: string | null;
  entered_by: string | null;
  /** Floor screens: the key of the save that made this row (the pipeline screen does not read it). */
  client_key?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface FlowTemplate {
  id: string;
  name: string;
  graph: { steps: Array<{ key: string; kind: FlowKind; title: string; assignee?: string; unit?: string; x: number; y: number }>; edges: Array<{ from: string; to: string; label?: string }> };
  created_by: string | null;
  created_at: string;
}
