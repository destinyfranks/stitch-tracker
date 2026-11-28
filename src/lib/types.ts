/** A single visual line of text reconstructed from the PDF. */
export interface Line {
  text: string;
  page: number;      // 1-based
  size: number;      // font height in PDF units
  y: number;         // baseline y (top of page = larger)
  gapBefore: number; // vertical distance from previous line on the same page (0 for first)
  bold: boolean;
  /** dominant font family of the line */
  font?: string;
  /** separate cells when the line has wide gaps (tables) */
  cells?: Cell[];
  /** horizontal extent of the line */
  x0?: number;
  x1?: number;
}

export interface Cell { x: number; end: number; text: string }

export type StepKind = 'row' | 'instruction' | 'repeat' | 'heading' | 'note' | 'text';

export interface Step {
  id: string;
  kind: StepKind;
  /** e.g. "Row 1 (RS)", "Rnds 5–8", "Next row" */
  label?: string;
  /** Instruction text; may contain size groups like `80 (88, 96)` that get resolved per size. */
  text: string;
  page: number;
  /** size names this step is limited to (from a heading like "XS / S / M") */
  onlyFor?: string[];
}

export interface Section {
  id: string;
  title: string;
  steps: Step[];
}

export interface InfoBlock {
  title: string;
  lines: string[];
}

export interface Pattern {
  title: string;
  designer?: string;
  sizes: string[];
  /** Front-matter blocks such as Materials, Gauge, Finished Measurements, Notes. */
  info: InfoBlock[];
  sections: Section[];
  pageCount: number;
  fileName: string;
}

export interface Progress {
  sizeIndex: number;
  /** true = show only the chosen size's numbers; false = show all sizes with the chosen one highlighted */
  focusSize: boolean;
  done: Record<string, boolean>;
  /** row counter per section */
  counters: Record<string, number>;
  /** repeat tallies per step */
  repeats: Record<string, number>;
  activeSection?: string;
  notes: string;
  /** centimeters or inches, where the pattern gives both */
  units?: 'metric' | 'imperial';
}

export interface Project {
  id: string;
  pattern: Pattern;
  progress: Progress;
  createdAt: number;
  updatedAt: number;
}
