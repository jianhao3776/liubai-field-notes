"use client";

import { useState, type FormEvent } from "react";

export function SubscribeForm() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email") }),
      });
      const payload = (await response.json()) as { message?: string; error?: string };
      setMessage(payload.message ?? payload.error ?? "暂时无法订阅，请稍后再试。");
      if (response.ok) form.reset();
    } catch {
      setMessage("暂时无法订阅，请稍后再试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="subscribe-form" onSubmit={submit}>
      <label className="sr-only" htmlFor="subscriber-email">邮箱地址</label>
      <input id="subscriber-email" name="email" type="email" autoComplete="email" placeholder="你的邮箱地址" required />
      <button type="submit" disabled={pending}>{pending ? "正在保存…" : "加入来信"}</button>
      <p className="form-message" aria-live="polite">{message}</p>
    </form>
  );
}
