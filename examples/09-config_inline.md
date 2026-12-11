# 09. 문서 설정

문서의 모든 블록에 깔리는 기본값과 스타일을 한곳에 적습니다. 첫 줄이 `config`인 블록입니다.

## 설정 블록

설정 블록은 그림이 없어서 원문 그대로 보입니다. `hide: yes`를 적으면 자리를 감춥니다.

```mdv
config
fill: lightyellow
gap: 16
style key {fill: navy}
style note {fill: white, border: dashed}
```

## 설정을 따르는 블록

아래 두 블록은 색을 적지 않았지만 설정의 채움색을 씁니다. `.key`와 `.note`도 설정에서 옵니다.

<div class="mdv-figure"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="75.6" viewBox="0 0 800 75.6" font-family="system-ui, sans-serif" font-size="14" data-mdv-engine="0.0.1"><rect x="0" y="0" width="800" height="75.6" fill="#ffffff"/><rect x="291.61" y="16" width="88.34" height="43.6" fill="#fff6c9" stroke="#333333" stroke-width="1.5"/><text x="335.78" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">기본을 따름</text><rect x="395.95" y="16" width="48.22" height="43.6" fill="#1f3a5f" stroke="#333333" stroke-width="1.5"/><text x="420.06" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#ffffff">강조</text><rect x="460.17" y="16" width="48.22" height="43.6" fill="#ffffff" stroke="#333333" stroke-width="1.5" stroke-dasharray="6 4"/><text x="484.28" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">메모</text></svg></div>

<div class="mdv-figure"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="108.8" viewBox="0 0 800 108.8" font-family="system-ui, sans-serif" font-size="14" data-mdv-engine="0.0.1"><rect x="0" y="0" width="800" height="108.8" fill="#ffffff"/><rect x="311.67" y="49.2" width="48.22" height="43.6" rx="8" fill="#fff6c9" stroke="#333333" stroke-width="1.5"/><text x="335.78" y="71" text-anchor="middle" dominant-baseline="central" fill="#222222">수집</text><rect x="375.89" y="49.2" width="48.22" height="43.6" rx="8" fill="#1f3a5f" stroke="#333333" stroke-width="1.5"/><text x="400" y="71" text-anchor="middle" dominant-baseline="central" fill="#ffffff">분석</text><rect x="440.11" y="49.2" width="48.22" height="43.6" rx="8" fill="#fff6c9" stroke="#333333" stroke-width="1.5"/><text x="464.22" y="71" text-anchor="middle" dominant-baseline="central" fill="#222222">보고</text><line x1="359.89" y1="71" x2="367.89" y2="71" stroke="#333333" stroke-width="1.5"/><polygon points="375.89,71 367.89,75 367.89,67" fill="#333333"/><line x1="424.11" y1="71" x2="432.11" y2="71" stroke="#333333" stroke-width="1.5"/><polygon points="440.11,71 432.11,75 432.11,67" fill="#333333"/><text x="400" y="28.6" text-anchor="middle" dominant-baseline="central" font-size="18" font-weight="bold" fill="#222222">다른 블록에서도 같은 모양</text></svg></div>

## 블록에서 덮어쓰기

블록 맨 위에 적은 값이 설정을 이깁니다.

<div class="mdv-figure"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="75.6" viewBox="0 0 800 75.6" font-family="system-ui, sans-serif" font-size="14" data-mdv-engine="0.0.1"><rect x="0" y="0" width="800" height="75.6" fill="#ffffff"/><rect x="311.72" y="16" width="76.23" height="43.6" fill="#d0e7f9" stroke="#333333" stroke-width="1.5"/><text x="349.84" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">이 블록만</text><rect x="427.95" y="16" width="60.33" height="43.6" fill="#d0e7f9" stroke="#333333" stroke-width="1.5"/><text x="458.11" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">파란색</text></svg></div>
