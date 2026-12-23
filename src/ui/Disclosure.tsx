// A closed section of the panel or the map: a button that opens a region in place. The region stays mounted while it
// is closed (the `hidden` attribute), so typed drafts survive.
import { useState, type ReactNode } from 'react';

export type SectionId = 'more' | 'road' | 'design-A' | 'design-B' | 'rules' | 'view';

export interface Section {
  id: SectionId;
  open: boolean;
  setOpen(open: boolean): void;
}

export function useSection(id: SectionId): Section {
  const [open, setOpen] = useState(false);
  return { id, open, setOpen };
}

const regionId = (id: SectionId) => `section-${id}`;

interface ButtonProps {
  section: Section;
  children: ReactNode;
  className?: string;
  /** The accessible name, where the visible text alone does not say what opens. */
  label?: string;
  title?: string;
}

export function DisclosureButton({ section, children, className, label, title }: ButtonProps) {
  return (
    <button
      type="button"
      className={`disclosure${className ? ` ${className}` : ''}`}
      aria-expanded={section.open}
      aria-controls={regionId(section.id)}
      aria-label={label}
      title={title}
      data-testid={`open-${section.id}`}
      onClick={() => section.setOpen(!section.open)}
    >
      <span className="disclosure-text">{children}</span>
      <svg className="chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

export function DisclosureRegion({ section, children, className }: { section: Section; children: ReactNode; className?: string }) {
  return (
    <div className={`region${className ? ` ${className}` : ''}`} id={regionId(section.id)} hidden={!section.open}>
      {children}
    </div>
  );
}
