// Compiled in CI (tsc --noEmit) to check the published types.
import { toRust, type Confidence, type RustFinding } from "targa-finding";
import { defaultOptions, find, findWith, labels, type AllowList, type ContactFinding, type Label, type Options } from "targa-contacts";

const allow: AllowList = { phones: ["+1 800 555 0199"], domains: ["example.com"] };
const options: Options = { emails: false, minConfidence: "medium", allow };
const found: ContactFinding[] = [...find("wa: +1 912 555 0100"), ...findWith("sampleuser@example.com", options)];
const first: Label | undefined = found[0]?.label;
const start: number | undefined = found[0]?.span.byteStart;
const confidence: Confidence | undefined = found[0]?.confidence;
const rust: RustFinding[] = found.map(toRust);
const all: Label[] = labels();
const defaults: boolean = defaultOptions().allow.phones.length === 0 && defaultOptions().phones;
export { first, start, confidence, rust, all, defaults };
