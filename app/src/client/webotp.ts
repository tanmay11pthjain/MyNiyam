"use client";
import { useEffect, useRef } from "react";

// Fills in the login code by itself when the SMS arrives (WebOTP: Android Chrome). The SMS must end
// with "@<this site's domain> #<code>" (see otpText on the server). Other browsers do nothing here;
// iPhones offer the code above the keyboard through autocomplete="one-time-code" instead.

type OtpCredential = Credential & { code: string };

/** `armed`: false to stop listening; a new value (e.g. the time a fresh code was sent) listens again. */
export function useWebOtp(onCode: (code: string) => void, armed: number | boolean = true) {
  const fn = useRef(onCode);
  useEffect(() => { fn.current = onCode; });
  useEffect(() => {
    if (armed === false || typeof window === "undefined" || !("OTPCredential" in window)) return;
    const ac = new AbortController();
    navigator.credentials
      .get({ otp: { transport: ["sms"] }, signal: ac.signal } as CredentialRequestOptions)
      .then((c) => { const code = (c as OtpCredential | null)?.code; if (code) fn.current(code.replace(/\D/g, "")); })
      .catch(() => { /* closed, timed out or not allowed: typing still works */ });
    return () => ac.abort();
  }, [armed]);
}
