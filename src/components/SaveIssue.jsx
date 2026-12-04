import React from 'react';

// شريط ثابت فوق الصفحة لما الحفظ يفشل، أو لما فيه تعديلات من قبل القفل متحفظتش.
// الهدف: مفيش بيانات تضيع من غير ما تعرف، ودايماً فيه طريق ترجّعها بيه.
export default function SaveIssue({ failed, issue, actions }) {
  if (issue && issue.recovered) {
    return (
      <section className="issue" role="alert">
        <b>فيه تعديلات من قبل القفل متحفظتش</b>
        <p>الحفظ كان فشل وقتها، فاتشالت متشفرة لحد ما تفتح الحساب. لو رجّعتها، هتحل محل البيانات الحالية (أي حاجة اتعملت بعدها في تاب تاني هتتلغي).</p>
        <div className="row">
          {issue.data && <button className="btn" onClick={actions.restore}>رجّعها</button>}
          <button className="sb" onClick={actions.downloadHeld}>نزّلها كنسخة احتياطية</button>
          <button className="sb" onClick={actions.dismiss}>تجاهلها</button>
        </div>
        {!issue.data && <p>الباسورد اتغير من ساعتها، فتقدر ترجّعها من "رجّع من نسخة احتياطية" بالباسورد القديم.</p>}
      </section>
    );
  }
  if (!failed) return null;
  const blocked = issue && issue.lockBlocked;
  return (
    <section className="issue" role="alert">
      <b>{blocked ? 'مقدرتش أحفظ قبل القفل' : 'آخر تعديلات متحفظتش'}</b>
      <p>{blocked
        ? 'الحساب لسه مفتوح عشان تعديلاتك متضيعش. غالباً مساحة التخزين خلصت أو المتصفح رفض الكتابة.'
        : 'التعديلات لسه موجودة هنا، بس متكتبتش على الجهاز. غالباً مساحة التخزين خلصت أو المتصفح رفض الكتابة. متقفلش الصفحة قبل ما تحفظ أو تنزّل نسخة.'}</p>
      <div className="row">
        <button className="btn" onClick={actions.retry}>جرّب تاني</button>
        <button className="sb" onClick={actions.download}>نزّل نسخة فيها التعديلات</button>
        {blocked && <button className="sb" onClick={actions.lockAnyway}>اقفل برضه</button>}
      </div>
      {blocked && <p>"اقفل برضه" بيشيل التعديلات متشفرة في الذاكرة لحد ما تفتح الحساب تاني. لو قفلت الصفحة قبلها هتضيع.</p>}
    </section>
  );
}
