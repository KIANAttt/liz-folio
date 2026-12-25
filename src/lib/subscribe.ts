import { SITE } from '@/config/site';

export interface SubscribeResult {
  ok: boolean;
  message: string;
}

let submitting = false;
let lastSubmission = { key: '', time: 0 };

export function getRssSubscribeUrl(origin = SITE.url): string {
  return new URL(SITE.subscribe.rssPath, origin).href;
}

export function getReaderLinks(rssUrl: string): { name: string; href: string }[] {
  const url = encodeURIComponent(rssUrl);
  return [
    { name: 'Follow', href: `https://app.follow.is/add?url=${url}` },
    { name: 'Feedly', href: `https://feedly.com/i/subscription/feed%2F${url}` },
    { name: 'Inoreader', href: `https://www.inoreader.com/?add_feed=${url}` },
  ];
}

// Buttondown requires a native form navigation for validation and CAPTCHA.
// Only the handoff is observable across origins, never subscription confirmation.
async function postForm(username: string, email: string): Promise<void> {
  if (window.navigator.onLine === false) throw new Error('网络已断开，请联网后重试。');
  const popup = window.open('about:blank', '_blank');
  if (!popup) throw new Error('浏览器阻止了订阅窗口，请允许弹窗后重试。');
  let timeout: number | undefined;
  try {
    popup.opener = null;
    const doc = popup.document;
    const form = doc.createElement('form');
    form.method = 'post';
    form.action = `https://buttondown.com/api/emails/embed-subscribe/${encodeURIComponent(username)}`;
    const addField = (name: string, value: string) => {
      const input = doc.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      form.append(input);
    };
    addField('email', email);
    addField('embed', '1');
    doc.body.append(form);
    await new Promise<void>((resolve, reject) => {
      timeout = window.setTimeout(() => {
        reject(new Error('订阅请求超时，请检查邮箱后再重试。'));
      }, 10000);
      popup.addEventListener(
        'pagehide',
        () => {
          if (popup.closed) reject(new Error('订阅窗口已关闭。'));
          else resolve();
        },
        { once: true }
      );
      form.submit();
    });
  } catch (error) {
    popup.close();
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function validEmail(email: string): boolean {
  if (email.length > 254) return false;
  const [local, domain, extra] = email.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined) return false;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) || /^\.|\.$|\.\./.test(local)) return false;
  const labels = domain.split('.');
  return (
    labels.length > 1 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  );
}

export async function submitSubscribe(emailInput: string): Promise<SubscribeResult> {
  const username = SITE.subscribe.buttondownUsername.trim();
  if (!username) {
    return { ok: false, message: '邮件订阅暂未开启，请使用 RSS 地址订阅。' };
  }
  const email = emailInput.trim();
  if (!validEmail(email)) {
    return { ok: false, message: '请填写有效的邮箱地址。' };
  }
  if (typeof window === 'undefined') {
    return { ok: false, message: '请在浏览器中订阅。' };
  }
  const key = `${username}|${email.toLowerCase()}`;
  if (submitting || (lastSubmission.key === key && Date.now() - lastSubmission.time < 30000)) {
    return { ok: false, message: '请勿重复提交，请查看订阅窗口与邮箱。' };
  }
  submitting = true;
  try {
    await postForm(username, email);
    lastSubmission = { key, time: Date.now() };
    return { ok: true, message: '已提交，请在 Buttondown 窗口确认邮箱。' };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '邮件订阅暂不可用。';
    return { ok: false, message: `${reason} 也可以使用 RSS 订阅。` };
  } finally {
    submitting = false;
  }
}
