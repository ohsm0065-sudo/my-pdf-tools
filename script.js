// 순서 바꾸기 탭에서 사용하는 페이지 상태 배열
let organizePages = []; // { origIndex, rotation, thumbUrl }
let organizeFileBuffer = null;
let organizeFileName = '';

// 서명 패드 상태
let hasSignatureDrawn = false;

document.addEventListener('DOMContentLoaded', () => {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  // 1. 탭 전환 이벤트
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

  // 2. 파일 선택 라벨 연결
  setupFileLabel('merge-files', 'merge-file-label', true);
  setupFileLabel('split-file', 'split-file-label', false);
  setupFileLabel('compress-file', 'compress-file-label', false);
  setupFileLabel('organize-file', 'organize-file-label', false);
  setupFileLabel('img2pdf-files', 'img2pdf-file-label', true);
  setupFileLabel('pdf2img-file', 'pdf2img-file-label', false);
  setupFileLabel('watermark-file', 'watermark-file-label', false);
  setupFileLabel('pagenum-file', 'pagenum-file-label', false);
  setupFileLabel('sign-file', 'sign-file-label', false);

  // 3. 순서 바꾸기 파일 선택 시 썸네일 렌더링
  document.getElementById('organize-file').addEventListener('change', loadOrganizeThumbnails);

  // 4. 서명 패드 초기화
  initSignaturePad();

  // 5. 각 기능 실행 버튼 이벤트 연결
  document.getElementById('btn-merge').addEventListener('click', handleMerge);
  document.getElementById('btn-split').addEventListener('click', handleSplit);
  document.getElementById('btn-compress').addEventListener('click', handleCompress);
  document.getElementById('btn-organize').addEventListener('click', handleOrganizeSave);
  document.getElementById('btn-img2pdf').addEventListener('click', handleImg2Pdf);
  document.getElementById('btn-pdf2img').addEventListener('click', handlePdf2Img);
  document.getElementById('btn-watermark').addEventListener('click', handleWatermark);
  document.getElementById('btn-pagenum').addEventListener('click', handlePageNumbers);
  document.getElementById('btn-sign').addEventListener('click', handleSignPdf);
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

// ==========================================
// 기능 1: PDF 합치기
// ==========================================
async function handleMerge() {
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

// ==========================================
// 기능 2: 페이지 추출
// ==========================================
async function handleSplit() {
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

// ==========================================
// 기능 3: 용량 줄이기
// ==========================================
async function handleCompress() {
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
    const pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true
    }).promise;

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

    triggerBlobDownload(compressedBlob, `용량축소_${file.name}`);
    showStatus(`✅ 압축 완료! (${originalMB} MB → ${newMB} MB)`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 용량 줄이기 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// 기능 4: 페이지 순서 바꾸기 · 회전 · 삭제
// ==========================================
async function loadOrganizeThumbnails(e) {
  const file = e.target.files[0];
  if (!file) return;

  organizeFileName = file.name;
  organizePages = [];
  const grid = document.getElementById('page-grid');
  grid.innerHTML = '';
  showStatus('페이지 썸네일을 불러오는 중입니다...', 'info');

  try {
    organizeFileBuffer = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(organizeFileBuffer.slice(0)),
      disableWorker: true
    }).promise;

    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const viewport = page.getViewport({ scale: 0.35 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;

      organizePages.push({
        origIndex: i - 1,
        rotation: 0,
        thumbUrl: canvas.toDataURL('image/jpeg', 0.7)
      });
    }

    renderOrganizeGrid();
    hideStatus();
  } catch (err) {
    console.error(err);
    showStatus('❌ PDF 미리보기를 불러오지 못했습니다.', 'error');
  }
}

function renderOrganizeGrid() {
  const grid = document.getElementById('page-grid');
  grid.innerHTML = '';

  organizePages.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'page-item';
    card.draggable = true;
    card.dataset.index = idx;

    card.innerHTML = `
      <div class="page-thumb-wrap">
        <img src="${item.thumbUrl}" style="transform: rotate(${item.rotation}deg);" alt="page">
      </div>
      <div class="page-meta">${idx + 1}번 (원본 ${item.origIndex + 1}쪽)</div>
      <div class="page-controls">
        <button type="button" class="page-ctrl-btn" title="왼쪽 이동" data-act="left">◀</button>
        <button type="button" class="page-ctrl-btn" title="90도 회전" data-act="rotate">↻</button>
        <button type="button" class="page-ctrl-btn del" title="삭제" data-act="del">✕</button>
        <button type="button" class="page-ctrl-btn" title="오른쪽 이동" data-act="right">▶</button>
      </div>
    `;

    // 버튼 이벤트 (이동, 회전, 삭제)
    card.querySelectorAll('.page-ctrl-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'left' && idx > 0) {
          [organizePages[idx - 1], organizePages[idx]] = [organizePages[idx], organizePages[idx - 1]];
        } else if (act === 'right' && idx < organizePages.length - 1) {
          [organizePages[idx + 1], organizePages[idx]] = [organizePages[idx], organizePages[idx + 1]];
        } else if (act === 'rotate') {
          item.rotation = (item.rotation + 90) % 360;
        } else if (act === 'del') {
          if (organizePages.length <= 1) {
            showStatus('최소 1페이지는 남아 있어야 합니다.', 'error');
            return;
          }
          organizePages.splice(idx, 1);
        }
        renderOrganizeGrid();
      });
    });

    // 드래그 앤 드롭 순서 변경
    card.addEventListener('dragstart', (ev) => {
      card.classList.add('dragging');
      ev.dataTransfer.setData('text/plain', idx);
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('dragover', (ev) => ev.preventDefault());
    card.addEventListener('drop', (ev) => {
      ev.preventDefault();
      const fromIdx = parseInt(ev.dataTransfer.getData('text/plain'), 10);
      const toIdx = idx;
      if (fromIdx === toIdx || isNaN(fromIdx)) return;
      const [moved] = organizePages.splice(fromIdx, 1);
      organizePages.splice(toIdx, 0, moved);
      renderOrganizeGrid();
    });

    grid.appendChild(card);
  });
}

async function handleOrganizeSave() {
  if (!organizeFileBuffer || organizePages.length === 0) {
    showStatus('먼저 순서나 회전을 편집할 PDF 파일을 선택해 주세요.', 'error');
    return;
  }

  const btn = document.getElementById('btn-organize');
  btn.disabled = true;
  showStatus('변경된 페이지 순서와 회전을 적용하는 중입니다...', 'info');

  try {
    const { PDFDocument, degrees } = window.PDFLib;
    const srcPdf = await PDFDocument.load(organizeFileBuffer.slice(0), { ignoreEncryption: true });
    const newPdf = await PDFDocument.create();

    const indices = organizePages.map((p) => p.origIndex);
    const copiedPages = await newPdf.copyPages(srcPdf, indices);

    copiedPages.forEach((page, i) => {
      const currentRot = page.getRotation().angle;
      const addedRot = organizePages[i].rotation;
      if (addedRot !== 0) {
        page.setRotation(degrees((currentRot + addedRot) % 360));
      }
      newPdf.addPage(page);
    });

    const pdfBytes = await newPdf.save();
    triggerDownload(pdfBytes, `편집_${organizeFileName}`);
    showStatus('✅ 순서 변경 및 저장 완료! 다운로드가 시작되었습니다.', 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ PDF 저장 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// 기능 5: 이미지를 PDF로 변환
// ==========================================
async function handleImg2Pdf() {
  const input = document.getElementById('img2pdf-files');
  const fitMode = document.getElementById('img-fit-select').value;
  const btn = document.getElementById('btn-img2pdf');

  if (!input.files || input.files.length === 0) {
    showStatus('PDF로 만들 이미지 파일을 1장 이상 선택해 주세요.', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('이미지를 PDF로 변환하는 중입니다...', 'info');

  try {
    const { PDFDocument } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();

    for (let i = 0; i < input.files.length; i++) {
      const file = input.files[i];
      showStatus(`이미지 처리 중 (${i + 1} / ${input.files.length}): ${file.name}`, 'info');

      // WebP 포함 모든 이미지를 캔버스를 거쳐 표준 PNG/JPEG로 변환
      const { bytes, isPng, width, height } = await normalizeImageForPdf(file);
      const embeddedImg = isPng
        ? await pdfDoc.embedPng(bytes)
        : await pdfDoc.embedJpg(bytes);

      if (fitMode === 'a4') {
        const a4W = 595.28;
        const a4H = 841.89;
        const page = pdfDoc.addPage([a4W, a4H]);
        const margin = 24;
        const maxW = a4W - margin * 2;
        const maxH = a4H - margin * 2;
        const ratio = Math.min(maxW / width, maxH / height);
        const drawW = width * ratio;
        const drawH = height * ratio;
        page.drawImage(embeddedImg, {
          x: (a4W - drawW) / 2,
          y: (a4H - drawH) / 2,
          width: drawW,
          height: drawH
        });
      } else {
        const page = pdfDoc.addPage([width, height]);
        page.drawImage(embeddedImg, { x: 0, y: 0, width, height });
      }
    }

    const pdfBytes = await pdfDoc.save();
    triggerDownload(pdfBytes, '이미지_변환_문서.pdf');
    showStatus(`✅ 총 ${input.files.length}장의 이미지가 PDF로 변환되었습니다!`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 이미지 변환 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function normalizeImageForPdf(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      const isPng = file.type === 'image/png';
      if (!isPng) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      canvas.toBlob(
        async (blob) => {
          const buf = await blob.arrayBuffer();
          resolve({ bytes: buf, isPng, width: img.width, height: img.height });
        },
        isPng ? 'image/png' : 'image/jpeg',
        0.92
      );
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ==========================================
// 기능 6: PDF를 사진(JPG/PNG)으로 변환 후 ZIP 다운로드
// ==========================================
async function handlePdf2Img() {
  const input = document.getElementById('pdf2img-file');
  const format = document.getElementById('img-format-select').value; // 'jpeg' or 'png'
  const scale = parseFloat(document.getElementById('img-scale-select').value);
  const btn = document.getElementById('btn-pdf2img');

  if (!input.files || !input.files[0]) {
    showStatus('사진으로 변환할 PDF 파일을 선택해 주세요.', 'error');
    return;
  }

  const file = input.files[0];
  const baseName = file.name.replace(/\.pdf$/i, '');
  btn.disabled = true;
  showStatus('PDF 페이지를 이미지로 변환하는 중입니다...', 'info');

  try {
    const buffer = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true
    }).promise;

    const zip = new JSZip();
    const ext = format === 'png' ? 'png' : 'jpg';
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      showStatus(`이미지 렌더링 중... (${pageNum} / ${pdfDoc.numPages}페이지)`, 'info');
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL(mime, 0.92);
      const base64Data = dataUrl.split(',')[1];

      const paddedNum = String(pageNum).padStart(3, '0');
      zip.file(`${baseName}_${paddedNum}.${ext}`, base64Data, { base64: true });
    }

    showStatus('ZIP 압축 파일을 생성하는 중입니다...', 'info');
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerBlobDownload(zipBlob, `${baseName}_이미지모음.zip`);
    showStatus(`✅ 총 ${pdfDoc.numPages}장 변환 완료! ZIP 파일 다운로드가 시작되었습니다.`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 이미지 변환 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// 기능 7: 텍스트 워터마크 넣기 (한글 완벽 지원)
// ==========================================
async function handleWatermark() {
  const input = document.getElementById('watermark-file');
  const text = document.getElementById('watermark-text').value.trim();
  const opacity = parseFloat(document.getElementById('watermark-opacity').value);
  const color = document.getElementById('watermark-color').value;
  const btn = document.getElementById('btn-watermark');

  if (!input.files || !input.files[0]) {
    showStatus('워터마크를 넣을 PDF 파일을 선택해 주세요.', 'error');
    return;
  }
  if (!text) {
    showStatus('워터마크로 넣을 문구를 입력해 주세요.', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('모든 페이지에 워터마크를 삽입하는 중입니다...', 'info');

  try {
    const { PDFDocument } = window.PDFLib;
    const buffer = await input.files[0].arrayBuffer();
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });

    // 한글 깨짐 방지를 위해 고해상도 캔버스로 투명 워터마크 PNG 생성
    const wmPngBytes = await createTextWatermarkPng(text, color, opacity);
    const wmImage = await pdfDoc.embedPng(wmPngBytes);

    const pages = pdfDoc.getPages();
    pages.forEach((page) => {
      const { width, height } = page.getSize();
      const targetW = width * 0.72;
      const targetH = (wmImage.height / wmImage.width) * targetW;

      page.drawImage(wmImage, {
        x: (width - targetW) / 2,
        y: (height - targetH) / 2,
        width: targetW,
        height: targetH
      });
    });

    const pdfBytes = await pdfDoc.save();
    triggerDownload(pdfBytes, `워터마크_${input.files[0].name}`);
    showStatus('✅ 워터마크 삽입 완료! 다운로드가 시작되었습니다.', 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 워터마크 처리 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function createTextWatermarkPng(text, color, opacity) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 700;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((-32 * Math.PI) / 180);

    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.font = 'bold 68px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();

    canvas.toBlob(async (blob) => {
      resolve(await blob.arrayBuffer());
    }, 'image/png');
  });
}

// ==========================================
// 기능 8: 쪽번호 넣기
// ==========================================
async function handlePageNumbers() {
  const input = document.getElementById('pagenum-file');
  const pos = document.getElementById('pagenum-pos').value;
  const format = document.getElementById('pagenum-format').value;
  const btn = document.getElementById('btn-pagenum');

  if (!input.files || !input.files[0]) {
    showStatus('쪽번호를 넣을 PDF 파일을 선택해 주세요.', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('페이지 번호를 삽입하는 중입니다...', 'info');

  try {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const buffer = await input.files[0].arrayBuffer();
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const pages = pdfDoc.getPages();
    const total = pages.length;
    const fontSize = 11;

    pages.forEach((page, idx) => {
      const current = idx + 1;
      let label = `${current} / ${total}`;
      if (format === 'dash') label = `- ${current} -`;
      else if (format === 'plain') label = `${current}`;

      const { width } = page.getSize();
      const textWidth = font.widthOfTextAtSize(label, fontSize);

      let x = (width - textWidth) / 2;
      if (pos === 'right') x = width - textWidth - 36;
      else if (pos === 'left') x = 36;

      page.drawText(label, {
        x,
        y: 24,
        size: fontSize,
        font,
        color: rgb(0.25, 0.25, 0.25)
      });
    });

    const pdfBytes = await pdfDoc.save();
    triggerDownload(pdfBytes, `쪽번호_${input.files[0].name}`);
    showStatus(`✅ 총 ${total}페이지에 쪽번호 삽입 완료!`, 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 쪽번호 삽입 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// 기능 9: 서명 패드 및 서명 넣기
// ==========================================
function initSignaturePad() {
  const canvas = document.getElementById('sign-canvas');
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';

  let drawing = false;

  const getCoords = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  };

  const startDraw = (e) => {
    drawing = true;
    hasSignatureDrawn = true;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const moveDraw = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawing = false;
  };

  canvas.addEventListener('mousedown', startDraw);
  canvas.addEventListener('mousemove', moveDraw);
  window.addEventListener('mouseup', endDraw);

  canvas.addEventListener('touchstart', startDraw, { passive: false });
  canvas.addEventListener('touchmove', moveDraw, { passive: false });
  canvas.addEventListener('touchend', endDraw);

  // 지우기 버튼
  document.getElementById('btn-clear-sign').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasSignatureDrawn = false;
  });

  // 서명 이미지 불러오기
  document.getElementById('sign-img-upload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const ratio = Math.min((canvas.width - 20) / img.width, (canvas.height - 20) / img.height);
      const w = img.width * ratio;
      const h = img.height * ratio;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      hasSignatureDrawn = true;
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

async function handleSignPdf() {
  const input = document.getElementById('sign-file');
  const targetPage = document.getElementById('sign-page-target').value;
  const pos = document.getElementById('sign-pos').value;
  const signWidth = parseInt(document.getElementById('sign-size').value, 10);
  const btn = document.getElementById('btn-sign');

  if (!input.files || !input.files[0]) {
    showStatus('서명을 넣을 PDF 파일을 선택해 주세요.', 'error');
    return;
  }
  if (!hasSignatureDrawn) {
    showStatus('먼저 서명 패드에 사인을 그리거나 이미지를 불러와 주세요.', 'error');
    return;
  }

  btn.disabled = true;
  showStatus('PDF 문서에 서명을 삽입하는 중입니다...', 'info');

  try {
    const { PDFDocument } = window.PDFLib;
    const buffer = await input.files[0].arrayBuffer();
    const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });

    const signCanvas = document.getElementById('sign-canvas');
    const signBlob = await new Promise((res) => signCanvas.toBlob(res, 'image/png'));
    const signBytes = await signBlob.arrayBuffer();
    const signImage = await pdfDoc.embedPng(signBytes);

    const signHeight = (signCanvas.height / signCanvas.width) * signWidth;
    const pages = pdfDoc.getPages();

    let targetIndices = [];
    if (targetPage === 'last') targetIndices = [pages.length - 1];
    else if (targetPage === 'first') targetIndices = [0];
    else targetIndices = pages.map((_, i) => i);

    targetIndices.forEach((idx) => {
      const page = pages[idx];
      const { width } = page.getSize();
      let x = width - signWidth - 40;
      if (pos === 'bottom-center') x = (width - signWidth) / 2;
      else if (pos === 'bottom-left') x = 40;

      page.drawImage(signImage, {
        x,
        y: 36,
        width: signWidth,
        height: signHeight
      });
    });

    const pdfBytes = await pdfDoc.save();
    triggerDownload(pdfBytes, `서명완료_${input.files[0].name}`);
    showStatus('✅ 서명 삽입 완료! 다운로드가 시작되었습니다.', 'success');
  } catch (err) {
    console.error(err);
    showStatus('❌ 서명 삽입 중 오류가 발생했습니다.', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// 공통 유틸리티 함수
// ==========================================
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
  triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}