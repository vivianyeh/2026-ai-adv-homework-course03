const { createApp, ref, computed, onMounted } = Vue;

createApp({
  setup() {
    if (!Auth.requireAuth()) return {};

    const loading = ref(true);
    const submitting = ref(false);
    const cartItems = ref([]);
    const form = ref({ recipientName: '', recipientEmail: '', recipientAddress: '', shippingMethod: 'home', isRemoteArea: false, isExpress: false });
    const errors = ref({});

    // 運費規則（與 src/utils/shipping.js 保持一致；實際金額以伺服器計算為準）
    const FEES = { HOME_BASE_FEE: 120, CVS_FEE: 60, FREE_SHIPPING_THRESHOLD: 1500, REMOTE_SURCHARGE: 200, EXPRESS_SURCHARGE: 250 };

    const cartTotal = computed(function () {
      return cartItems.value.reduce(function (sum, item) {
        return sum + item.product.price * item.quantity;
      }, 0);
    });

    // 宅配基本運費（小計滿 1,500 免運）— 供配送卡片即時顯示
    const homeFee = computed(function () {
      return cartTotal.value >= FEES.FREE_SHIPPING_THRESHOLD ? 0 : FEES.HOME_BASE_FEE;
    });

    const shippingFee = computed(function () {
      let fee;
      if (form.value.shippingMethod === 'cvs') {
        fee = FEES.CVS_FEE;
      } else {
        fee = homeFee.value;
      }
      if (form.value.isRemoteArea) fee += FEES.REMOTE_SURCHARGE;
      if (form.value.isExpress) fee += FEES.EXPRESS_SURCHARGE;
      return fee;
    });

    const grandTotal = computed(function () {
      return cartTotal.value + shippingFee.value;
    });

    function validate() {
      errors.value = {};
      if (!form.value.recipientName.trim()) errors.value.recipientName = '請輸入收件人姓名';
      if (!form.value.recipientEmail.trim()) {
        errors.value.recipientEmail = '請輸入 Email';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.recipientEmail)) {
        errors.value.recipientEmail = 'Email 格式不正確';
      }
      if (!form.value.recipientAddress.trim()) errors.value.recipientAddress = '請輸入收件地址';
      return Object.keys(errors.value).length === 0;
    }

    async function submitOrder() {
      if (!validate() || submitting.value) return;
      submitting.value = true;
      try {
        const res = await apiFetch('/api/orders', {
          method: 'POST',
          body: JSON.stringify(form.value)
        });
        Notification.show('訂單已建立，正在前往付款...', 'success');
        window.location.href = '/ecpay/payment/' + res.data.id;
      } catch (err) {
        Notification.show(err?.data?.message || '訂單建立失敗', 'error');
      } finally {
        submitting.value = false;
      }
    }

    onMounted(async function () {
      try {
        const res = await apiFetch('/api/cart');
        cartItems.value = res.data.items;
        if (cartItems.value.length === 0) {
          window.location.href = '/cart';
          return;
        }
      } catch (e) {
        window.location.href = '/cart';
        return;
      }
      loading.value = false;
    });

    return { loading, submitting, cartItems, form, errors, cartTotal, homeFee, shippingFee, grandTotal, submitOrder };
  }
}).mount('#app');
