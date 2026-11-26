const trackingUrl = document.getElementById('tracking-url');
const copyButton = document.getElementById('copy-tracking');
const copyStatus = document.getElementById('copy-status');

if (trackingUrl) {
  trackingUrl.value = location.origin + location.pathname;
}

if (copyButton && trackingUrl) {
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl.value);
      copyStatus.textContent = 'تم نسخ الرابط. احفظه في مكان تقدر ترجع له.';
    } catch {
      trackingUrl.focus();
      trackingUrl.select();
      copyStatus.textContent = 'تم تحديد الرابط. انسخه من الخانة.';
    }
  });
}

const refreshUsageBtn = document.getElementById('refresh-usage');
const orderUsageOut = document.getElementById('order-usage-out');

if (refreshUsageBtn && orderUsageOut) {
  refreshUsageBtn.addEventListener('click', async () => {
    if (refreshUsageBtn.disabled) return;
    refreshUsageBtn.disabled = true;
    orderUsageOut.textContent = 'جارٍ تحديث بيانات الاستهلاك...';
    try {
      const response = await fetch('/api/usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: location.origin + location.pathname }),
      });
      const data = await response.json();
      if (!data.ok) {
        orderUsageOut.textContent =
          data.error === 'not_ready'
            ? 'الشريحة ما زالت قيد التجهيز.'
            : 'تعذر جلب بيانات الاستهلاك حاليًا.';
        return;
      }
      const lines = (data.devices || []).map((d, i) => {
        const parts = [`الشريحة ${i + 1}`];
        if (d.usage?.formatted) parts.push(`الاستهلاك الإجمالي: ${d.usage.formatted}`);
        if (d.remaining?.formatted) parts.push(`المتبقي: ${d.remaining.formatted}`);
        if (d.daily?.formatted) parts.push(`الاستهلاك اليومي: ${d.daily.formatted}`);
        if (d.status) parts.push(`الحالة: ${d.status}`);
        return parts.join('\n');
      });
      orderUsageOut.textContent = lines.length
        ? lines.join('\n\n')
        : 'الشريحة مفعّلة وجاهزة. سيظهر الاستهلاك بمجرد بدء استخدام البيانات.';
    } catch {
      orderUsageOut.textContent = 'تعذر الاتصال بالخادم حاليًا.';
    } finally {
      refreshUsageBtn.disabled = false;
    }
  });
}
