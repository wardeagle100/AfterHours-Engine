import { ComplianceBar } from "./ComplianceBar";
import { RegulatedNotices } from "./StateHealthNotices";

/**
 * Slim compliance footer: the approved 18+ / AI / 2257 line with drawer links,
 * plus the statutory helpline block for regulated-geo visitors only.
 * Longer legal copy lives in the Terms and AI & 2257 drawers.
 */
export function SiteFooter() {
  return (
    <footer className="px-3 pb-24 pt-6 sm:pb-10">
      <div className="mx-auto max-w-[460px] space-y-5">
        <RegulatedNotices variant="footer" />
        <ComplianceBar />
      </div>
    </footer>
  );
}
