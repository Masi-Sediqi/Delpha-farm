import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";

const endpoint = (import.meta.env.VITE_API_ROOT || "/api") + "/admin/backup";
const labels = {
  fa: {
    download: "دانلود بک‌آپ", upload: "انتخاب فایل بک‌آپ", restore: "تأیید و بازیابی",
    note: "بک‌آپ جدید شامل ریکاردها، تنظیمات، حساب‌های کاربران، صلاحیت‌ها و سطل زباله است. رمز فایل را جداگانه نگه دارید. بدون آن بازیابی ممکن نیست.",
    password: "رمز بک‌آپ (حداقل ۱۲ حرف یا عدد)", confirm: "تکرار رمز برای دانلود", mismatch: "رمزها یکسان نیستند.", users: "حساب‌های کاربران",
    rule: "تنها ریکاردهای موجود در فایل که در سیستم نیستند اضافه می‌شوند. اگر معلومات یک ریکارد متفاوت باشد، بازیابی متوقف می‌شود.",
    added: "ریکارد قابل افزودن", same: "بدون تغییر", conflict: "دارای اختلاف", busy: "لطفاً صبر کنید…",
    invalid: "رمز اشتباه است یا فایل معتبر نیست.", failed: "عملیات انجام نشد. اتصال و دسترسی ادمین را بررسی کنید.",
    large: "حجم فایل بیشتر از حد مجاز ۵۰ مگابایت است.", done: "بازیابی انجام شد. برای دیدن معلومات تازه صفحه را بازخوانی کنید.",
    reload: "بازخوانی صفحه", blocked: "به دلیل اختلاف معلومات، هیچ تغییری انجام نشد.",
  },
  ps: {
    download: "بیک اپ ډاونلوډ کړئ", upload: "د بیک اپ فایل وټاکئ", restore: "تایید او بېرته راګرځول",
    note: "نوی بیک اپ ریکارډونه، تنظیمات، کاروونکي، اجازې او کثافات لري. رمز خوندي وساتئ. له رمز پرته بېرته راګرځول ممکن نه دي.",
    password: "د بیک اپ رمز (لږ تر لږه ۱۲ توري)", confirm: "د ډاونلوډ لپاره رمز بیا ولیکئ", mismatch: "رمزونه یو شان نه دي.", users: "د کاروونکو حسابونه",
    rule: "یوازې ورک ریکارډونه زیاتېږي. که معلومات توپیر ولري، عملیات درېږي.",
    added: "نوي ریکارډونه", same: "بې بدلون", conflict: "توپیر", busy: "مهرباني وکړئ انتظار وکړئ…",
    invalid: "رمز یا فایل ناسم دی.", failed: "اتصال او د اډمین اجازه وګورئ.", large: "فایل له ۵۰ مېګابایټه لوی دی.",
    done: "معلومات بېرته راوګرځول شول.", reload: "پاڼه تازه کړئ", blocked: "معلومات توپیر لري. بدلون ونه شو.",
  },
  en: {
    download: "Download backup", upload: "Choose backup file", restore: "Confirm restore",
    note: "New backups include records, settings, user accounts, permissions and trash. Keep the passphrase separately. It is required to restore the file.",
    password: "Backup passphrase (12 characters minimum)", confirm: "Repeat passphrase for download", mismatch: "Passphrases do not match.", users: "User accounts",
    rule: "Only missing records are added. If records differ, the restore stops without changing any data.",
    added: "To add", same: "Unchanged", conflict: "Conflicts", busy: "Please wait…",
    invalid: "Incorrect passphrase or invalid file.", failed: "Check your connection and administrator access.", large: "File exceeds 50 MB.",
    done: "Restore complete. Reload to see the latest records.", reload: "Reload", blocked: "Conflicting records found. No changes made.",
  },
};

export default function BackupPanel({ language }) {
  const t = labels[language] || labels.fa;
  const input = useRef(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [review, setReview] = useState(null);
  const [done, setDone] = useState(false);

  async function run(file, restore = false) {
    if (busy) return;
    if (!file && password.length < 12) return setMessage(t.password);
    if (!file && password !== confirmation) return setMessage(t.mismatch);
    setBusy(true);
    setMessage("");
    setReview(null);
    try {
      if (file?.size > 50 * 1024 * 1024) return setMessage(t.large);
      const path = !file ? "/export" : restore ? "?restore=true" : "";
      const response = await fetch(endpoint + path, {
        credentials: "include", cache: "no-store", method: "POST",
        headers: { "Content-Type": "application/json", ...(file && password ? { "X-Backup-Key": encodeURIComponent(password) } : {}) },
        body: file || JSON.stringify({ password }),
      });
      if (response.status === 413) return setMessage(t.large);
      if ([400, 422].includes(response.status)) return setMessage(t.invalid);
      if (response.status === 409) return setMessage(t.blocked);
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return setMessage(t.failed);
      if (!file) {
        const blob = await response.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "delpha-backup-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
        link.click();
        setConfirmation("");
        setPassword("");
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        if (blob.size > 50 * 1024 * 1024) setMessage(t.large);
        return;
      }
      const result = await response.json();
      if (restore && result.ok) {
        setPassword("");
        setConfirmation("");
        return setDone(true);
      }
      const rows = Object.values(result.report);
      const sum = key => rows.reduce((total, row) => total + row[key], 0);
      setReview({ file, users: result.report.__users, added: sum("added"), same: sum("unchanged"), conflict: sum("conflicts") });
    } catch {
      setMessage(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return <section className="settings-data-card" aria-busy={busy}>
    <p>{t.note}</p>
    <p>{t.rule}</p>
    <div className="settings-form-grid">
      <label>{t.password}
        <input type="password" autoComplete="new-password" maxLength={256} disabled={busy || done}
          value={password} onChange={e => { setPassword(e.target.value); setReview(null); setMessage(""); }} />
      </label>
      <label>{t.confirm}
        <input type="password" autoComplete="new-password" maxLength={256} disabled={busy || done}
          value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      </label>
    </div>
    <div className="settings-data-actions" style={{ marginTop: 16 }}>
      <button type="button" disabled={busy || done} onClick={() => run()}><Download size={18}/>{t.download}</button>
      <button type="button" disabled={busy || done} onClick={() => input.current.click()}><Upload size={18}/>{t.upload}</button>
      <input type="file" accept=".json,application/json" ref={input} onChange={event => {
        const file = event.target.files[0];
        event.target.value = "";
        if (file) run(file);
      }}/>
    </div>
    <p role="status">{busy ? t.busy : done ? t.done : message}</p>
    {review && <div>
      <bdi>{review.file.name}</bdi>
      {review.users && <p>{t.users} · {t.added} {review.users.added} · {t.same} {review.users.unchanged} · {t.conflict} {review.users.conflicts}</p>}
      <p>{t.added} {review.added} · {t.same} {review.same} · {t.conflict} {review.conflict}</p>
      {review.conflict > 0 ? <p role="alert">{t.blocked}</p> : review.added > 0 &&
        <button className="settings-save" type="button" onClick={() => run(review.file, true)}>{t.restore}</button>}
    </div>}
    {done && <button className="settings-save" type="button" onClick={() => window.location.reload()}>{t.reload}</button>}
  </section>;
}
