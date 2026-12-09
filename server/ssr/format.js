export const formatNumber = (n) => new Intl.NumberFormat("uk-UA").format(n || 0);

export const formatDate = (iso) =>
  iso
    ? new Intl.DateTimeFormat("uk-UA", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso))
    : "—";

export function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
