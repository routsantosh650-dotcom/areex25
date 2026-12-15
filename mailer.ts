import nodemailer from 'nodemailer';

export type InvoiceEmailKind = 'purchase' | 'renewal' | 'expiring_soon' | 'expired';

export interface InvoiceEmailPayload {
  to: string;
  kind?: InvoiceEmailKind;
  isRenewal?: boolean;
  orderId: string;
  paymentId: string;
  planId: string;
  hostname: string;
  datacenterNode: string;
  amountInr: number;
  endpoint?: string;
  panelUrl: string;
  panelPassword?: string;
  expiresAt: string;
}

function createTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendOrderInvoiceEmail(data: InvoiceEmailPayload): Promise<void> {
  const transporter = createTransporter();
  if (!transporter) {
    console.warn('[mailer] SMTP_HOST/SMTP_USER/SMTP_PASS not set in .env — skipping official invoice email.');
    return;
  }

  const kind: InvoiceEmailKind = data.kind || (data.isRenewal ? 'renewal' : 'purchase');
  const from = (process.env.SMTP_FROM || `"Areex Cloud Billing" <${process.env.SMTP_USER}>`).trim();
  const expiryFormatted = new Date(data.expiresAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const shortId = data.orderId.slice(-8);
  const subjectMap: Record<InvoiceEmailKind, string> = {
    purchase: `Invoice & Server Details — ${data.hostname} (#${shortId})`,
    renewal: `Renewal Invoice (+28 Days) — ${data.hostname} (#${shortId})`,
    expiring_soon: `Renewal Reminder Invoice — ${data.hostname} expires on ${expiryFormatted}`,
    expired: `Server Suspended (28-Day Cycle Expired) — Renewal Invoice #${shortId}`,
  };
  const badgeMap: Record<InvoiceEmailKind, string> = {
    purchase: 'Areex Cloud · Official Invoice & Server Details',
    renewal: 'Areex Cloud · +28-Day Renewal Invoice',
    expiring_soon: 'Areex Cloud · Upcoming Renewal Invoice',
    expired: 'Areex Cloud · Expiry & Auto-Suspension Notice',
  };
  const headingMap: Record<InvoiceEmailKind, string> = {
    purchase: 'Your Server is Ready',
    renewal: 'Server Renewed (+28 Days)',
    expiring_soon: 'Your Server Expires Soon',
    expired: 'Server Suspended — Renewal Due',
  };

  const isDueNotice = kind === 'expiring_soon' || kind === 'expired';
  const amountLabel = isDueNotice ? 'Renewal Amount Due' : 'Amount Paid';
  const amountColor = isDueNotice ? '#fbbf24' : '#34d399';
  const ctaText = isDueNotice ? 'Renew Server Now (+28 Days) →' : 'Open Control Panel →';
  const ctaHref = isDueNotice ? 'https://areexcloud.site/client' : data.panelUrl;

  const html = `
  <div style="background:#07060a;color:#f8fafc;font-family:Arial,Helvetica,sans-serif;padding:32px 16px;">
    <div style="max-width:580px;margin:0 auto;background:#0e1018;border:1px solid #262938;border-radius:16px;overflow:hidden;">
      <div style="padding:24px 28px;border-bottom:1px solid #1f2230;background:linear-gradient(135deg,#180c14,#0e1018);">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c084fc;font-weight:bold;">
          ${badgeMap[kind]}
        </div>
        <h1 style="margin:8px 0 4px;font-size:22px;color:#ffffff;">
          ${headingMap[kind]}
        </h1>
        <p style="margin:0;font-size:13px;color:#94a3b8;">
          Invoice <strong style="color:#e2e8f0;">#${data.orderId}</strong> · Ref <strong style="color:#e2e8f0;">${data.paymentId}</strong>
        </p>
      </div>

      <div style="padding:24px 28px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
          <tr><td style="padding:8px 0;color:#94a3b8;border-bottom:1px solid #1c1f2e;">Server Name</td><td style="padding:8px 0;text-align:right;font-weight:bold;color:#ffffff;border-bottom:1px solid #1c1f2e;">${data.hostname}</td></tr>
          <tr><td style="padding:8px 0;color:#94a3b8;border-bottom:1px solid #1c1f2e;">Plan ID</td><td style="padding:8px 0;text-align:right;color:#e2e8f0;border-bottom:1px solid #1c1f2e;">${data.planId}</td></tr>
          <tr><td style="padding:8px 0;color:#94a3b8;border-bottom:1px solid #1c1f2e;">Datacenter Node</td><td style="padding:8px 0;text-align:right;color:#e2e8f0;border-bottom:1px solid #1c1f2e;">${data.datacenterNode}</td></tr>
          <tr><td style="padding:8px 0;color:#94a3b8;border-bottom:1px solid #1c1f2e;">Server IP:Port</td><td style="padding:8px 0;text-align:right;font-family:monospace;color:#38bdf8;font-weight:bold;border-bottom:1px solid #1c1f2e;">${data.endpoint || 'Check Control Panel'}</td></tr>
          <tr><td style="padding:8px 0;color:#94a3b8;border-bottom:1px solid #1c1f2e;">${amountLabel}</td><td style="padding:8px 0;text-align:right;font-weight:bold;color:${amountColor};border-bottom:1px solid #1c1f2e;">₹${data.amountInr} INR</td></tr>
          <tr><td style="padding:8px 0;color:#94a3b8;">${kind === 'expired' ? 'Expired On' : 'Valid Until (28-Day Cycle)'}</td><td style="padding:8px 0;text-align:right;color:#fbbf24;font-weight:bold;">${expiryFormatted}</td></tr>
        </table>

        <div style="background:#080a10;border:1px solid #1f2436;border-radius:12px;padding:16px;margin-bottom:20px;font-size:13px;">
          <div style="font-weight:bold;color:#ffffff;margin-bottom:6px;">Control Panel Access</div>
          <div style="color:#94a3b8;margin-bottom:4px;">Panel URL: <a href="${data.panelUrl}" style="color:#38bdf8;">${data.panelUrl}</a></div>
          <div style="color:#94a3b8;">Login Email: <strong style="color:#ffffff;">${data.to}</strong></div>
          <div style="color:#94a3b8;margin-top:4px;">Password: <strong style="color:#ffffff;">${data.panelPassword ? data.panelPassword : 'Same as your Areex Cloud Client Area password'}</strong></div>
        </div>

        <a href="${ctaHref}" style="display:inline-block;background:#9333ea;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:12px 22px;border-radius:10px;">
          ${ctaText}
        </a>
        <a href="https://areexcloud.site/client" style="display:inline-block;margin-left:10px;background:#181b28;color:#e2e8f0;text-decoration:none;font-weight:bold;font-size:13px;padding:12px 18px;border-radius:10px;border:1px solid #2c3147;">
          Client Area &amp; Invoices
        </a>
      </div>
    </div>
  </div>`;

  await transporter.sendMail({ from, to: data.to, subject: subjectMap[kind], html });
  console.log(`[mailer] Sent ${kind} email to ${data.to} for ${data.orderId}`);
}
