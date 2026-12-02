import { getCustodianFromEnv } from "@/config/compliance";
import { siteConfig } from "@/config/siteConfig";

/**
 * 18 U.S.C. §2257 / custodian notice.
 * Values come only from NEXT_PUBLIC_CUSTODIAN_* — never hardcode PII in source.
 */
export function CustodianFooter() {
  const custodian = getCustodianFromEnv();

  return (
    <footer className="mt-auto border-t border-zinc-800 bg-zinc-950 px-4 py-8 text-xs leading-relaxed text-zinc-500">
      <div className="mx-auto max-w-3xl space-y-3">
        <p>
          All characters portrayed are fictional adults clearly 25 years of age
          or older. {siteConfig.character.name} is a 100% fictional character.
          No real-person likenesses, LoRAs, or celebrities.
        </p>
        <p>{siteConfig.compliance.syntheticDisclosure}</p>
        <p>
          <span className="font-medium text-zinc-400">
            Custodian of Records (18 U.S.C. §2257)
          </span>
          <br />
          {custodian.name}
          {custodian.address ? (
            <>
              <br />
              {custodian.address}
            </>
          ) : null}
          {custodian.email ? (
            <>
              <br />
              {custodian.email}
            </>
          ) : null}
          {custodian.phone ? (
            <>
              <br />
              {custodian.phone}
            </>
          ) : null}
        </p>
        <p className="text-zinc-600">
          VA 2257 and AI voice-consent artifacts are retained offline only.
        </p>
      </div>
    </footer>
  );
}
