# Localization fix list

Audit of 2026-12-28. This was the list of what to fix.

## Status, 2026-12-29

Machine fixes by `gpt-6-luna` were applied: 13 translations changed. 1 listed items were judged correct as they stand (mostly names and loanwords) and left alone. Variables and alphabets were checked by script; no native speaker has reviewed the wording. The findings below are the original audit.

## How this was checked

- **Scripted checks, every string:** 23,133 translations across 33 locales.
- **Model review, sample only:** `gpt-6-luna` read 1,320 translations (5.7% of the total). Strings outside the sample have not been reviewed for meaning.
- Findings are machine judgements. Confirm each before changing it.
- `fix-list.json` beside this file lists every item.

## Summary

| Check | Translations | Distinct strings |
| --- | ---: | ---: |
| Model review: medium | 14 | |

## Model review findings

| Severity | Locale | Key | English | Now | Problem | Suggested |
| --- | --- | --- | --- | --- | --- | --- |
| medium | az | `breaking release` | `breaking release` | `təcili buraxılış` | “Təcili buraxılış” means an urgent release, not a breaking release with incompatible changes. | `uyğunsuz dəyişiklikləri olan buraxılış` |
| medium | bg | `breaking release` | `breaking release` | `версия с несъвместими промени` | This describes a version with incompatible changes, rather than a breaking release. | `версия с несъвместими промени` |
| medium | da | `Open Saved` | `Open Saved` | `Åbn Gemt` | “Gemt” reads as a label rather than the saved-items section. | `Åbn gemte opslag` |
| medium | es | `Open Saved` | `Open Saved` | `Abrir Guardados` | “Guardados” is vague here; the label should identify saved posts. | `Abrir publicaciones guardadas` |
| medium | kk | `Clear recent searches and reading history for this profile, …` | `Clear recent searches and reading history for this profile, including Reader on this serve…` | `Осы профильдің соңғы іздеулері мен оқу тарихын, соның ішінде осы сервердегі Оқу режимінің …` | Turns the product name “Reader” into a generic reading mode and adds its history. | `Осы профильдің соңғы іздеулері мен оқу тарихын, соның ішінде осы сервердегі Reader қолданб…` |
| medium | ko | `Clear recent searches and reading history for this profile, …` | `Clear recent searches and reading history for this profile, including Reader on this serve…` | `이 서버의 읽기 모드 기록을 포함해 이 프로필의 최근 검색 기록과 읽기 기록을 지울까요? 북마크와 뮤트 목록은 그대로 유지돼요.` | Says “reading mode history” instead of naming Reader. | `이 서버의 Reader도 포함해 이 프로필의 최근 검색 기록과 읽기 기록을 지울까요? 북마크와 뮤트 목록은 그대로 유지돼요.` |
| medium | ms | `Apply comment sorting` | `Apply comment sorting` | `Guna susunan komen` | “Guna susunan komen” means use the comment arrangement, not apply sorting. | `Gunakan pengisihan komen` |
| medium | ms | `Clear recent searches and reading history for this profile, …` | `Clear recent searches and reading history for this profile, including Reader on this serve…` | `Padam carian terkini dan sejarah bacaan bagi profil ini, termasuk dalam Pembaca pada pelay…` | Treats “Reader” as the generic “reader” and omits that it is on this server. | `Profil ini akan memadam carian terkini dan sejarah bacaan, termasuk Reader pada pelayan in…` |
| medium | ms | `Connect Reddit for reports and blocking` | `Connect Reddit for reports and blocking` | `Sambungkan akaun Reddit untuk melapor dan menyekat` | Adds “account,” which is absent from the source label. | `Sambungkan Reddit untuk melapor dan menyekat` |
| medium | ms | `title must match at least one; one per line` | `title must match at least one; one per line` | `tajuk mesti sepadan dengan sekurang-kurangnya satu kata kunci; satu setiap baris` | Adds “keywords,” which the English does not specify. | `tajuk mesti sepadan dengan sekurang-kurangnya satu; satu setiap baris` |
| medium | nb | `Delete this feed` | `Delete this feed` | `Slett denne strømmen` | “Strømmen” means a stream/current and is not the UI term for a feed here. | `Slett denne feeden` |
| medium | nl | `Joined on Reddit` | `Joined on Reddit` | `Lid op Reddit` | Means “member on Reddit,” not the date someone joined Reddit. | `Lid geworden op Reddit` |
| medium | pt-PT | `Joined on Reddit` | `Joined on Reddit` | `Adesão no Reddit` | “Adesão” means membership or joining, not when the user joined Reddit. | `Entrou no Reddit` |
| medium | ru | `Joined on Reddit` | `Joined on Reddit` | `Вы подписаны на Reddit` | This says the user is subscribed to Reddit, not that they joined on Reddit. | `Вы присоединились на Reddit` |
