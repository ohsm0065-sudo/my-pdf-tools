document.addEventListener('DOMContentLoaded', () => {
  // PDF.js 워커 설정 (로컬 file:// 및 웹 환경 모두 호환)
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  // 1. 탭 전환 이벤트 연결
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');

      tabButtons.forEach((b) => b.classList.remove('active'));
      tabPanels.forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      document.getElementById(targetId).classList.add('active');
      hideStatus();
    });
  });

  // 2. 파일 선택 시 화면에 파일명 즉시 표시
  setupFileLabel('merge-files', 'merge-file-label', true);
  setupFileLabel('split-file', 'split-file-label', false);
  setupFileLabel('compress-file', 'compress-file-label', false);

  // 3. 실행 버튼 이벤트 연결
  document.getElementById('btn-merge').addEventListener('click', handleMerge);
  document.getElementById('btn-split').addEventListener('click', handleSplit);
  document.getElementById('btn-compress').addEventListener('click', handleCompress);
});

function setupFileLabel(inputId, labelId, isMultiple) {
  const input = document.getElementById(inputId);
  const label = document.getElementById(labelId);
  const dropArea = input.closest('.file-drop-area');

  input.addEventListener('change', () => {
    if (!input.files || input.files.length === 0) return;

    dropArea.classList.add('has-file');
    if (isMultiple) {
      const names = Array.from(input.files).map((f) => f.name).join(', ');
      label.textContent = `선택됨 (${input.files.length}개): ${names}`;
    } else {
      const sizeMB = (input.files[0].size / (1024 * 1024)).toFixed(2);
      label.textContent = `선택됨: ${input.files[0].name} (${sizeMB} MB)`;
    }
    hideStatus();
  });
}

function showStatus(message, type = 'info') {
  const box = document.getElementById('status-box');
  box.textContent = message;
  box.className = `status-box ${type}`;
}

function hideStatus() {
  const box = document.getElementById('status-box');
  box.className = 'status-box hidden';
}

// 기능 1: PDF 합치기
async function handleMerge() {
  if (!window.PDFLib) {
    showStatus('PDF 라이브러리가 로드되지 않았습니다. 인터넷 연결을 확인하세요.', 'error');
    return;
  }

  const input = document.getElementById('merge-files');
  const btn = document.getElementById('btn-merge');

  if (!input.files || input.files.length < 2) {
    showStatus('합칠 PDF 파일을 2개 이상 선택해 주세요.', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('PDF 파일을 하나로 합치는 중입니다...', 'info');

  try {
    const { PDFDocument } = window.PDFLib;
    const mergedPdf = await PDFDocument.create();

    for (let i = 0; i < input.files.length; i++) {
      const file = input.files[i];
      showStatus(`파일 처리 중 (${i + 1} / ${input.files.length}): ${file.name}`, 'info');
      const buffer = await file.arrayBuffer();
      const pdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
      copiedPages.forEach((page) => mergedPdf.addPage(page));
    }

    const pdfBytes = await mergedPdf.save();
    triggerDownload(pdfBytes, '합쳐진_문서.pdf');
    showStatus('✅ PDF 합치기 완료! 다운로드가 시작되었습니다.', 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 병합 중 오류가 발생했습니다. 암호가 걸린 PDF인지 확인해 주세요.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// 기능 2: 페이지 추출
async function handleSplit() {
  if (!window.PDFLib) {
    showStatus('PDF 라이브러리가 로드되지 않았습니다. 인터넷 연결을 확인하세요.', 'error');
    return;
  }

  const input = document.getElementById('split-file');
  const rangeStr = document.getElementById('page-range').value.trim();
  const btn = document.getElementById('btn-split');

  if (!input.files || !input.files[0]) {
    showStatus('먼저 원본 PDF 파일을 선택해 주세요.', 'error');
    return;
  }
  if (!rangeStr) {
    showStatus('추출할 페이지 번호를 입력해 주세요. (예: 1, 3, 5-7)', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('선택한 페이지를 추출하고 있습니다...', 'info');

  try {
    const { PDFDocument } = window.PDFLib;
    const buffer = await input.files[0].arrayBuffer();
    const srcPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const totalPages = srcPdf.getPageCount();

    const indices = parsePageNumbers(rangeStr, totalPages);
    if (indices.length === 0) {
      showStatus(`❌ 유효하지 않은 페이지 번호입니다. (전체 페이지: 1 ~ ${totalPages}쪽)`, 'error');
      btn.disabled = false;
      return;
    }

    const newPdf = await PDFDocument.create();
    const copiedPages = await newPdf.copyPages(srcPdf, indices);
    copiedPages.forEach((page) => newPdf.addPage(page));

    const pdfBytes = await newPdf.save();
    triggerDownload(pdfBytes, `추출_${input.files[0].name}`);
    showStatus(`✅ 총 ${indices.length}페이지 추출 완료! 다운로드가 시작되었습니다.`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 페이지 추출 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// 기능 3: PDF 용량 줄이기
async function handleCompress() {
  if (!window.pdfjsLib || !window.jspdf) {
    showStatus('압축 라이브러리가 로드되지 않았습니다. 인터넷 연결을 확인하세요.', 'error');
    return;
  }

  const input = document.getElementById('compress-file');
  const quality = parseFloat(document.getElementById('quality-select').value);
  const btn = document.getElementById('btn-compress');

  if (!input.files || !input.files[0]) {
    showStatus('용량을 줄일 PDF 파일을 선택해 주세요.', 'error');
    return;
  }

  const file = input.files[0];
  const originalMB = (file.size / (1024 * 1024)).toFixed(2);

  btn.disabled = true;
  showStatus(`문서를 분석하는 중... (원본: ${originalMB} MB)`, 'info');

  try {
    const buffer = await file.arrayBuffer();
    // disableWorker: true 옵션으로 로컬(file://) 및 모든 브라우저에서 CORS 오류 원천 차단
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true
    });
    const pdfDoc = await loadingTask.promise;

    const { jsPDF } = window.jspdf;
    let outPdf = null;
    const scale = quality >= 0.7 ? 1.4 : quality >= 0.5 ? 1.15 : 0.95;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      showStatus(`용량 압축 진행 중... (${pageNum} / ${pdfDoc.numPages}페이지)`, 'info');

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const imgData = canvas.toDataURL('image/jpeg', quality);

      const orientation = canvas.width > canvas.height ? 'l' : 'p';
      if (!outPdf) {
        outPdf = new jsPDF({
          orientation,
          unit: 'pt',
          format: [canvas.width, canvas.height],
          compress: true
        });
      } else {
        outPdf.addPage([canvas.width, canvas.height], orientation);
      }

      outPdf.addImage(imgData, 'JPEG', 0, 0, canvas.width, canvas.height, undefined, 'FAST');
    }

    const compressedBlob = outPdf.output('blob');
    const newMB = (compressedBlob.size / (1024 * 1024)).toFixed(2);

    const url = URL.createObjectURL(compressedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `용량축소_${file.name}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showStatus(`✅ 압축 완료! (${originalMB} MB → ${newMB} MB)`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 용량 줄이기 중 오류가 발생했습니다. 암호가 걸린 PDF인지 확인해 주세요.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function parsePageNumbers(rangeStr, maxPages) {
  const pages = new Set();
  const parts = rangeStr.split(',');

  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;

    if (part.includes('-')) {
      const [s, e] = part.split('-').map((n) => parseInt(n.trim(), 10));
      if (!isNaN(s) && !isNaN(e) && s >= 1 && e <= maxPages && s <= e) {
        for (let i = s; i <= e; i++) pages.add(i - 1);
      }
    } else {
      const num = parseInt(part, 10);
      if (!isNaN(num) && num >= 1 && num <= maxPages) {
        pages.add(num - 1);
      }
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

function triggerDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}