import type { Confidence, Finding } from "targa-finding";

export type { Confidence, Finding, Kind, Reason, Span } from "targa-finding";

/**
 * The platform's own contacts, never reported: the support line, the help
 * address, the official accounts. Every list is optional.
 */
export interface AllowList {
  /**
   * Phone numbers, in any format. Only the digits are compared, and a number
   * matches with or without its country code as long as seven or more digits
   * agree from the end.
   */
  phones?: readonly string[];
  /** Email addresses; case does not matter. */
  emails?: readonly string[];
  /**
   * Handles, with or without "@"; case does not matter. They are allowed
   * under every app and as a bare @handle.
   */
  handles?: readonly string[];
  /** Domains whose email addresses are all allowed, subdomains included. */
  domains?: readonly string[];
}

/** What to look for and what to leave out. Every field is optional. */
export interface Options {
  /** Report phone numbers. Default true. */
  phones?: boolean;
  /** Report email addresses. Default true. */
  emails?: boolean;
  /**
   * Report messenger apps: names with a handle or number, invitations and
   * app links. Default true. When off, a number next to an app name is still
   * reported as a "phone".
   */
  messengers?: boolean;
  /** Report @handles that name no app. Default true. */
  handles?: boolean;
  /** Leave out findings below this confidence. Default "low", which reports everything. */
  minConfidence?: Confidence;
  /** The platform's own contacts, never reported. */
  allow?: AllowList;
}

/** A contact finding: `kind` is always "contact" and a span is always set. */
export interface ContactFinding extends Finding {
  kind: "contact";
  /** "phone", "email", "handle" or an app label: see labels(). */
  label: Label;
  span: NonNullable<Finding["span"]>;
}

/** The labels a contact finding can carry with the bundled rule files. */
export type Label =
  | "phone"
  | "email"
  | "handle"
  | "whatsapp"
  | "telegram"
  | "signal"
  | "wechat"
  | "line"
  | "instagram"
  | "snapchat"
  | "kik";

/**
 * Finds every contact in `text` with the default options. The findings are
 * sorted by where they start and never overlap. `value` is the contact in
 * plain form: a phone number as digits, with a leading "+" when one was
 * written; an email in lower case; a handle without "@"; empty for an
 * invitation that gives no handle.
 */
export declare function find(text: string): ContactFinding[];

/** Finds every contact in `text` with the given options. Throws a TypeError for a malformed option. */
export declare function findWith(text: string, options?: Options): ContactFinding[];

/** Everything on, every confidence, nothing allowed: a fresh object each call. */
export declare function defaultOptions(): Required<Omit<Options, "allow">> & { allow: Required<AllowList> };

/** The labels a finding can carry: "phone", "email", "handle", then one per app in data/apps.json. */
export declare function labels(): Label[];
