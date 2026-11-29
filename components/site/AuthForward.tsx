"use client";

import { useEffect } from "react";

/**
 * Sign-in emails and Google send people back to the site root. Forward those visits, and
 * anyone already signed in, straight into the app.
 */
export function AuthForward() {
  useEffect(() => {
    const { search, hash } = window.location;
    const isCallback =
      /[?&](code|token_hash|error_description)=/.test(search) || /(access_token|error_description)=/.test(hash);
    let signedIn = false;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        if (/^sb-.+-auth-token$/.test(localStorage.key(i) || "")) signedIn = true;
      }
    } catch {}
    if (isCallback || signedIn) window.location.replace(`/app${search}${hash}`);
  }, []);
  return null;
}
