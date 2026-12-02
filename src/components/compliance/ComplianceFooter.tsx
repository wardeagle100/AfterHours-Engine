import { getCustodianFromEnv } from "@/config/compliance";
import { siteConfig } from "@/config/siteConfig";
import { SamhsaHelplineNotice } from "./StateHealthNotices";

/**
 * Compliance footer: synthetic 2257 exemption, registered agent, custodian.
 * Values from NEXT_PUBLIC_BUSINESS_ENTITY_NAME + NEXT_PUBLIC_REGISTERED_AGENT_ADDRESS
 * (and legacy NEXT_PUBLIC_CUSTODIAN_*). Never hardcode PII in source.
 */
export function ComplianceFooter() {
  const custodian = getCustodianFromEnv();

  return (
    <footer className="mt-auto border-t border-white/5 bg-transparent px-4 py-8 text-xs leading-relaxed text-white/35">
      <div className="mx-auto max-w-[430px] space-y-3">
        <p>
          All characters portrayed are fictional adults clearly 25 years of age
          or older. {siteConfig.character.name} is a 100% fictional character.
          No real-person likenesses, LoRAs, or celebrities.
        </p>
        <p>{siteConfig.compliance.syntheticDisclosure}</p>
        <p>
          <span className="font-medium text-white/55">
            18 U.S.C. §2257 exemption notice
          </span>
          <br />
          All visual depictions displayed on this website are synthetically /
          computer-generated and do not portray any actual human being. Pursuant
          to 18 U.S.C. §2257 and 28 C.F.R. 75, records are not required to be
          maintained for such synthetic depictions. This material is exempt from
          the record-keeping requirements of 18 U.S.C. §2257.
        </p>
        <p>
          <span className="font-medium text-white/55">
            Business entity / registered agent
          </span>
          <br />
          {custodian.businessEntityName}
          {custodian.registeredAgentAddress ? (
            <>
              <br />
              Registered agent: {custodian.registeredAgentAddress}
            </>
          ) : null}
        </p>
        <p>
          <span className="font-medium text-white/55">
            Custodian of Records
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
        <p className="text-white/25">
          VA 2257 and AI voice-consent artifacts are retained offline only. Age
          verification stores only age_verified + age_verification_provider —
          zero government-ID / PII retention.
        </p>
        <SamhsaHelplineNotice />
      </div>
    </footer>
  );
}
