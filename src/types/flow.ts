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
