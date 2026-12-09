const { PDFDocument } = PDFLib;

// 탭 전환 기능
function openTab(tabName) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(tabName).classList.add('active');
  event.target.classList.add('active');
  document.getElementById('status').innerText = '';
}

// 1. PDF 합치기 기능
async function mergePDFs() {
  const input = document.getElementById('merge-files');
  const status = document.getElementById('status');
  
  if (input.files.length < 2) {
    alert('최소 2개 이상의 PDF 파일을 선택해주세요.');
    return;
  }

  status.innerText = 'PDF 병합 중... 잠시만 기다려주세요.';
  try {
    const mergedPdf = await PDFDocument.create();

    for (const file of input.files) {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await PDFDocument.load(arrayBuffer);
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
      copiedPages.forEach((page) => mergedPdf.addPage(page));
    }

    const pdfBytes = await mergedPdf.save();
    downloadBlob(pdfBytes, 'merged_document.pdf');
    status.innerText = '병합 완료! 다운로드가 시작됩니다.';
  } catch (err) {
    console.error(err);
    status.innerText = '오류가 발생했습니다. 암호가 걸린 PDF인지 확인해주세요.';
  }
}

// 2. PDF 페이지 추출 기능
async function extractPages() {
  const fileInput = document.getElementById('split-file');
  const rangeInput = document.getElementById('page-range').value;
  const status = document.getElementById('status');

  if (!fileInput.files[0] || !rangeInput) {
    alert('PDF 파일과 추출할 페이지 번호를 입력해주세요.');
    return;
  }

  status.innerText = '페이지 추출 중...';
  try {
    const arrayBuffer = await fileInput.files[0].arrayBuffer();
    const srcPdf = await PDFDocument.load(arrayBuffer);
    const totalPages = srcPdf.getPageCount();
    const newPdf = await PDFDocument.create();

    // 입력된 페이지 범위 파싱 (예: "1, 3-5" -> [0, 2, 3, 4])
    const pageIndices = parsePageRange(rangeInput, totalPages);
    if (pageIndices.length === 0) {
      alert(`유효한 페이지 번호를 입력하세요. (전체 페이지 수: ${totalPages}쪽)`);
      status.innerText = '';
      return;
    }

    const copiedPages = await newPdf.copyPages(srcPdf, pageIndices);
    copiedPages.forEach(page => newPdf.addPage(page));

    const pdfBytes = await newPdf.save();
    downloadBlob(pdfBytes, 'extracted_pages.pdf');
    status.innerText = '추출 완료! 다운로드가 시작됩니다.';
  } catch (err) {
    console.error(err);
    status.innerText = '오류가 발생했습니다.';
  }
}

// 페이지 문자열을 0부터 시작하는 인덱스 배열로 변환
function parsePageRange(rangeStr, maxPages) {
  const indices = new Set();
  const parts = rangeStr.split(',');
  for (let part of parts) {
    part = part.trim();
    if (part.includes('-')) {
      const [start, end] = part.split('-').map(Number);
      if (start >= 1 && end <= maxPages && start <= end) {
        for (let i = start; i <= end; i++) indices.add(i - 1);
      }
    } else {
      const page = Number(part);
      if (page >= 1 && page <= maxPages) indices.add(page - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

// 파일 다운로드 헬퍼 함수
function downloadBlob(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}