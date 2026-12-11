# 08. 조각 되풀이

한 블록 안에서 같은 모양을 여러 번 놓습니다. `define 이름` 아래에 들여써서 조각을 만들고, `use 이름`으로 놓습니다.

## 카드 세 장

<div class="mdv-figure"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="167.2" viewBox="0 0 800 167.2" font-family="system-ui, sans-serif" font-size="14" data-mdv-engine="0.0.1"><rect x="0" y="0" width="800" height="167.2" fill="#ffffff"/><rect x="165.11" y="16" width="136.56" height="135.2" fill="#fff6c9" stroke="#333333" stroke-width="1.5"/><text x="233.39" y="49.8" text-anchor="middle" dominant-baseline="central" font-weight="bold" fill="#222222">로그인</text><text x="233.39" y="117.4" text-anchor="middle" dominant-baseline="central" fill="#222222">계정을 확인한다</text><rect x="325.67" y="16" width="136.56" height="135.2" fill="#fff6c9" stroke="#333333" stroke-width="1.5"/><text x="393.95" y="49.8" text-anchor="middle" dominant-baseline="central" font-weight="bold" fill="#222222">주문</text><text x="393.95" y="117.4" text-anchor="middle" dominant-baseline="central" fill="#222222">재고를 확인한다</text><rect x="486.22" y="16" width="148.67" height="135.2" fill="#d0e7f9" stroke="#333333" stroke-width="1.5"/><text x="560.56" y="49.8" text-anchor="middle" dominant-baseline="central" font-weight="bold" fill="#222222">결제</text><text x="560.56" y="117.4" text-anchor="middle" dominant-baseline="central" fill="#222222">카드사에 요청한다</text><line x1="301.67" y1="83.6" x2="317.67" y2="83.6" stroke="#333333" stroke-width="1.5"/><polygon points="325.67,83.6 317.67,87.6 317.67,79.6" fill="#333333"/><line x1="462.22" y1="83.6" x2="478.22" y2="83.6" stroke="#333333" stroke-width="1.5"/><polygon points="486.22,83.6 478.22,87.6 478.22,79.6" fill="#333333"/></svg></div>

조각에 붙인 이름(`#login`)으로 화살표를 잇고, 놓는 자리에서 속성을 덮어씁니다.

## 한 블록 안에서 모양과 내용 나누기

`---` 아래에 내용을 따로 적을 수도 있습니다.

<div class="mdv-figure"><svg xmlns="http://www.w3.org/2000/svg" width="800" height="75.6" viewBox="0 0 800 75.6" font-family="system-ui, sans-serif" font-size="14" data-mdv-engine="0.0.1"><rect x="0" y="0" width="800" height="75.6" fill="#ffffff"/><rect x="16" y="16" width="446.4" height="43.6" fill="#d0e7f9" stroke="#333333" stroke-width="1.5"/><text x="239.2" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">주간 회의</text><rect x="486.4" y="16" width="297.6" height="43.6" fill="#ffffff" stroke="#333333" stroke-width="1.5"/><text x="635.2" y="37.8" text-anchor="middle" dominant-baseline="central" fill="#222222">2026-12-10</text></svg></div>
