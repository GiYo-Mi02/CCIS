// Explicit one-batch invocation of the local Edge worker. The Edge function owns
// queue leases, SMTP classification and reconciliation for both environments.
const secret = process.env.LOCAL_EMAIL_WORKER_SECRET;
if (!secret) throw new Error('Set LOCAL_EMAIL_WORKER_SECRET for the local Edge runtime.');
const response = await fetch('http://127.0.0.1:55321/functions/v1/process-email-queue', {
  method: 'POST',
  redirect: 'error',
  headers: { 'Content-Type': 'application/json', 'x-queue-worker-secret': secret },
  body: '{}',
});
if (!response.ok) throw new Error('Local email worker returned HTTP ' + response.status);
console.log('Local email queue batch finished.');
