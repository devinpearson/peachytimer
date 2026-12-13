/** The site's about, contact and legal pages live on the Toastmasters dashboard (tm-dashboard-js). */
export const DASHBOARD_URL = "https://reports.devinpearson.me";

const LINKS = [
  { href: DASHBOARD_URL, label: "Toastmasters dashboard" },
  { href: `${DASHBOARD_URL}/about`, label: "About" },
  { href: `${DASHBOARD_URL}/contact`, label: "Contact" },
  { href: `${DASHBOARD_URL}/terms`, label: "Terms of Use" },
] as const;

export function Footer() {
  return (
    <footer className="mt-auto border-t border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950">
      <div className="mx-auto max-w-3xl space-y-4 px-6 py-8 text-center">
        <nav aria-label="Site information">
          <ul className="flex flex-wrap justify-center gap-x-5 text-sm">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="inline-flex min-h-11 items-center text-gray-700 underline hover:text-gray-950 dark:text-gray-300 dark:hover:text-white"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
          The names &quot;Toastmasters International&quot;, &quot;Toastmasters&quot; and the Toastmasters International
          emblem are trademarks protected in the United States, Canada and other countries where Toastmasters clubs
          exist.
        </p>
        <p className="text-xs text-gray-600 dark:text-gray-400">
          © {new Date().getFullYear()} Devin Pearson. An independent, unofficial tool for clubs, not affiliated with or
          endorsed by Toastmasters International.
        </p>
      </div>
    </footer>
  );
}
