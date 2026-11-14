import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { QrCode, Download, Printer, Copy, Check, School, Smartphone } from 'lucide-react';

interface Props {
  parentUrl: string;
  schoolName?: string;
  subTitle?: string;
  logoUrl?: string | null;
}

export function QrCodeSection({
  parentUrl,
  schoolName = 'موقع Nidaa',
  subTitle = 'نظام المتابعة المباشرة لانصراف الطلاب',
  logoUrl = null,
}: Props) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  useEffect(() => {
    if (!parentUrl) return;

    QRCode.toDataURL(
      parentUrl,
      {
        width: 400,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err, url) => {
        if (!err && url) {
          setDataUrl(url);
        }
      }
    );
  }, [parentUrl]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(parentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'school-dismissal-qr.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Interactive QR Display Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8">
        <div className="max-w-xl mx-auto text-center">
          {logoUrl && !logoError ? (
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-3 p-1.5 shadow-xs overflow-hidden">
              <img
                src={logoUrl}
                alt={`شعار ${schoolName}`}
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3">
              <QrCode className="w-6 h-6" />
            </div>
          )}

          <h3 className="text-xl font-extrabold text-slate-900 mb-1">
            رمز QR لأولياء الأمور · {schoolName}
          </h3>
          <p className="text-sm text-slate-600 mb-6 font-medium">
            يستطيع ولي الأمر مسح هذا الرمز بكاميرا الجوال لمتابعة الإعلانات مباشرة دون تسجيل دخول أو تحميل تطبيق
          </p>

          {/* QR Code Container */}
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-6 sm:p-8 inline-block shadow-inner mb-6">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`رمز QR لمدرسة ${schoolName}`}
                className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-xl bg-white p-2 shadow-xs border border-slate-200"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-slate-400">
                جاري توليد الرمز...
              </div>
            )}

            <div className="mt-4 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              <span>رابط شاشة المتابعة المباشرة</span>
            </div>
            <p className="text-[11px] text-slate-500 font-mono mt-0.5 truncate max-w-xs mx-auto" dir="ltr">
              {parentUrl}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={handlePrint}
              type="button"
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة ملصق البوابة</span>
            </button>

            <button
              onClick={handleDownload}
              type="button"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تحميل كصورة PNG</span>
            </button>

            <button
              onClick={handleCopyLink}
              type="button"
              className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors cursor-pointer border border-slate-200"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'تم نسخ الرابط!' : 'نسخ الرابط'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hidden Printable Gate Poster (visible only on @media print) */}
      <div id="printable-qr-poster" className="hidden print:block text-center font-sans">
        <div className="border-4 border-slate-900 rounded-3xl p-10 max-w-xl mx-auto my-6 text-center">
          <div className="flex items-center justify-center gap-3 mb-4">
            {logoUrl && !logoError ? (
              <div className="w-16 h-16 rounded-2xl bg-white border-2 border-slate-200 flex items-center justify-center p-1 overflow-hidden">
                <img
                  src={logoUrl}
                  alt={schoolName}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-emerald-700 text-white flex items-center justify-center">
                <School className="w-8 h-8" />
              </div>
            )}
            <div className="text-right">
              <h1 className="text-2xl font-black text-slate-900">{schoolName}</h1>
              <p className="text-sm font-bold text-slate-600">{subTitle}</p>
            </div>
          </div>

          <div className="my-8 py-4 border-y-2 border-slate-200">
            <h2 className="text-3xl font-extrabold text-emerald-800 mb-2">
              امسح الرمز لمتابعة حالة الانصراف
            </h2>
            <p className="text-base font-semibold text-slate-700">
              تابع لحظة بلحظة موعد خروج ابنك/ابنتك دون الحاجة للانتظار في الزحام
            </p>
          </div>

          {dataUrl && (
            <div className="my-6">
              <img
                src={dataUrl}
                alt="QR Code"
                className="w-72 h-72 mx-auto border-4 border-slate-900 rounded-2xl p-2"
              />
            </div>
          )}

          <div className="mt-8 space-y-2 text-sm text-slate-700 font-bold bg-slate-50 p-4 rounded-xl border border-slate-200">
            <p>1. افتح كاميرا هاتفك المحمول ووجّهها نحو الرمز أعلاه</p>
            <p>2. اضغط على الرابط الظاهر للدخول فوراً</p>
            <p>3. ستظهر تحديثات الصفوف والبوابات تلقائياً دون تحديث الصفحة</p>
          </div>

          <div className="mt-8 text-xs text-slate-400">
            خدمة مجانية مخصصة لأولياء الأمور · لا يتطلب تسجيل دخول أو تثبيت أي تطبيق
          </div>
        </div>
      </div>
    </div>
  );
}
