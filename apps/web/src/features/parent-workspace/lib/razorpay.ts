// Opens Razorpay's own payment window. Card and UPI details are typed there and
// never reach our pages or server.

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpayReply {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
}

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if ((window as RazorpayWindow).Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); loading = null; reject(new Error('Payment window did not load')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Resolves with the payment, or null when the parent closed the window. */
export async function openRazorpay(order: { orderId: string; keyId: string; amount: number }, schoolName: string): Promise<RazorpayReply | null> {
  await loadScript();
  return new Promise((resolve) => {
    const Razorpay = (window as RazorpayWindow).Razorpay!;
    new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: Math.round(order.amount * 100),
      currency: 'INR',
      name: schoolName,
      theme: { color: '#1B2A4E' },
      handler: (reply: RazorpayReply) => resolve(reply),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
}
