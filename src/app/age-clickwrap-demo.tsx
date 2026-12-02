"use client";

import { useState } from "react";
import { AgeClickwrap } from "@/components/compliance/AgeClickwrap";

export function AgeClickwrapDemo() {
  const [attested, setAttested] = useState(false);
  return (
    <AgeClickwrap attested={attested} onAttest={() => setAttested(true)} />
  );
}
