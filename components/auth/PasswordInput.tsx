"use client";
import { useState } from "react";

/** Password field with a Show/Hide button, so people on phones can check what they typed. */
export default function PasswordInput(props: { name?: string; autoComplete: string; minLength?: number }) {
  const [show, setShow] = useState(false);
  return (
    <span style={{ position: "relative", display: "block" }}>
      <input name={props.name || "password"} type={show ? "text" : "password"} autoComplete={props.autoComplete}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={props.minLength}
        style={{ paddingRight: "4.5rem", width: "100%" }} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}
        style={{ position: "absolute", right: ".4rem", top: "50%", transform: "translateY(-50%)", background: "none",
          border: 0, color: "inherit", opacity: .8, fontSize: ".85rem", fontWeight: 600, padding: ".4rem .5rem", cursor: "pointer" }}>
        {show ? "Hide" : "Show"}
      </button>
    </span>
  );
}
