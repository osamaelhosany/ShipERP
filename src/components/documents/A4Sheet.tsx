import React from 'react';

/** One A4 portrait page (210 x 297 mm). Prints at true A4 scale with no browser margins. */
export const A4Sheet: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`a4-sheet ${className}`}>{children}</div>
);
