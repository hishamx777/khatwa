import React from 'react';

// لو حصل خطأ في أي شاشة، بدل ما الصفحة تفضى بنعرض رسالة بسيطة من غير تفاصيل تقنية.
// البيانات المتخزنة مش بتتأثر، لأنها بتتحفظ متشفرة أول بأول.
export default class ErrorBoundary extends React.Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth" role="alert">
        <section className="card">
          <h2>حصلت مشكلة</h2>
          <p className="small">بياناتك المحفوظة سليمة ومتشفرة. اعمل refresh وادخل تاني.</p>
          <div className="row"><button className="btn" onClick={() => location.reload()}>refresh</button></div>
        </section>
      </div>
    );
  }
}
