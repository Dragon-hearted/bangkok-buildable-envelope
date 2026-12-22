/** Design areas carry one decimal, so the floor table can add up to the card's GFA as printed. */
export const area = (x: number) =>
  `${x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m²`;
