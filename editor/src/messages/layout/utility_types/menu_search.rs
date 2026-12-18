//! Fuzzy search shared by every menu with a search box: the menu bar, the context menus and the node catalog, so they all find and rank entries alike.

use super::widgets::input_widgets::MenuListEntrySections;
use frizbee::{CaseMatching, Config, Matcher, Pattern, PatternConfig};

/// The label is what's searched for first, so a match there counts for the most.
const LABEL_WEIGHT: u32 = 4;

/// A search keyword is another name for the entry, so a match there counts for less than one in the label but more than one in the breadcrumb or the search tags.
const KEYWORD_WEIGHT: u32 = 3;

/// A match in the breadcrumb or the search tags counts for the least, half as much as one in the label.
const PATH_AND_TAG_WEIGHT: u32 = 2;

/// Each word of a search tolerates one typo (a wrong, missing or extra letter) per this many letters, so short words must be typed as they are.
const LETTERS_PER_TYPO: usize = 4;

/// An entry a search found, with what it matched, for the menu to show why it was found.
#[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct MenuSearchResult {
	/// The values leading to the entry from the menu searched.
	#[serde(rename = "valuePath")]
	pub value_path: Vec<String>,
	/// The search keyword the entry was found by, when that matched better than its label.
	pub keyword: Option<String>,
	/// The positions of the label's characters the search matched, counted in Unicode code points.
	#[serde(rename = "labelMatches")]
	pub label_matches: Vec<u32>,
	/// The positions of the keyword's characters the search matched, counted in Unicode code points.
	#[serde(rename = "keywordMatches")]
	pub keyword_matches: Vec<u32>,
}

/// An entry that can be picked, with the text a search may find it by.
struct Candidate<'a> {
	value_path: Vec<String>,
	label: &'a str,
	/// The labels of the submenus it's in followed by its own, so a search's words can be split between them.
	path: String,
	keywords: &'a [String],
	tags: &'a [String],
}

/// The text holding an entry's best match.
enum MatchedText<'a> {
	Label,
	Keyword(&'a str),
	PathOrTag,
}

/// The submenu reached by following `value_path` from the top of a menu, or the menu itself for an empty path.
pub fn submenu_sections<'a>(sections: &'a MenuListEntrySections, value_path: &[String]) -> Option<&'a MenuListEntrySections> {
	value_path
		.iter()
		.try_fold(sections, |sections, value| sections.iter().flatten().find(|entry| entry.value == *value).map(|entry| &entry.children))
}

/// Every entry a search finds at any depth of a menu, best match first, keeping the menu's order among equal matches.
/// An entry with a submenu is found as its submenu's entries, which are what can be picked.
pub fn search_menu_entries(sections: &MenuListEntrySections, search: &str) -> Vec<MenuSearchResult> {
	let (keyed, words): (Vec<&str>, Vec<&str>) = search.split_whitespace().partition(|word| is_keyed(word));
	let keyed: Vec<(String, String)> = keyed
		.into_iter()
		.filter_map(|word| word.split_once(':'))
		.map(|(key, value)| (key.to_lowercase(), value.to_lowercase()))
		.collect();

	let mut candidates = Vec::new();
	collect_candidates(sections, &mut Vec::new(), &mut Vec::new(), &mut candidates);
	candidates.retain(|candidate| keyed_words_match(&keyed, candidate.tags));

	// With only `key:value` words, every entry they match is found, in the menu's own order
	if words.is_empty() {
		return candidates
			.into_iter()
			.map(|candidate| MenuSearchResult {
				value_path: candidate.value_path,
				..Default::default()
			})
			.collect();
	}

	// Every word must match, each matched literally rather than as query syntax, with as many typos as its length allows
	let patterns: Vec<Pattern> = words
		.iter()
		.map(|word| Pattern::new(word, PatternConfig::default()).max_typos(Some((word.chars().count() / LETTERS_PER_TYPO) as u16)))
		.collect();
	let mut matcher = Matcher::from_patterns(&patterns, &Config::default().casing(CaseMatching::Ignore));

	let labels: Vec<&str> = candidates.iter().map(|candidate| candidate.label).collect();
	let mut label_scores = vec![None; candidates.len()];
	for found in matcher.match_list(&labels) {
		label_scores[found.index as usize] = Some(found.score);
	}

	// Each keyword is matched by itself, so a strong one isn't diluted by the others, and an entry's best keyword is the one it's found by
	let (keyword_owners, keywords): (Vec<usize>, Vec<&str>) = candidates
		.iter()
		.enumerate()
		.flat_map(|(index, candidate)| candidate.keywords.iter().map(move |keyword| (index, keyword.as_str())))
		.unzip();
	let mut best_keywords: Vec<Option<(u16, &str)>> = vec![None; candidates.len()];
	for found in matcher.match_list(&keywords) {
		let owner = keyword_owners[found.index as usize];
		if best_keywords[owner].is_none_or(|(score, _)| found.score > score) {
			best_keywords[owner] = Some((found.score, keywords[found.index as usize]));
		}
	}

	// Without a match in its label or a keyword, an entry may be found by its words split between the submenus' labels and its own, like "filter blur"
	// for "Raster › Filter › Blur", or by its plain tags
	let paths: Vec<&str> = candidates.iter().map(|candidate| candidate.path.as_str()).collect();
	let (tag_owners, tags): (Vec<usize>, Vec<&str>) = candidates
		.iter()
		.enumerate()
		.flat_map(|(index, candidate)| candidate.tags.iter().filter(|tag| !is_keyed(tag)).map(move |tag| (index, tag.as_str())))
		.unzip();
	let mut other_scores = vec![None; candidates.len()];
	let path_matches = matcher.match_list(&paths).into_iter().map(|found| (found.index as usize, found.score));
	let tag_matches = matcher.match_list(&tags).into_iter().map(|found| (tag_owners[found.index as usize], found.score));
	for (index, score) in path_matches.chain(tag_matches) {
		other_scores[index] = other_scores[index].max(Some(score));
	}

	// An entry's best match is in its label or a keyword, whichever scores higher once weighted, or else in its breadcrumb or tags
	let mut found: Vec<(u32, Candidate, MatchedText)> = candidates
		.into_iter()
		.enumerate()
		.filter_map(|(index, candidate)| {
			let label_score = label_scores[index].map(|score| u32::from(score) * LABEL_WEIGHT);
			let keyword = best_keywords[index].map(|(score, keyword)| (u32::from(score) * KEYWORD_WEIGHT, keyword));
			let other_score = other_scores[index].map(|score| u32::from(score) * PATH_AND_TAG_WEIGHT);

			let (score, matched_text) = match (label_score, keyword) {
				(Some(label_score), Some((keyword_score, keyword))) if keyword_score > label_score => (keyword_score, MatchedText::Keyword(keyword)),
				(Some(label_score), _) => (label_score, MatchedText::Label),
				(None, Some((keyword_score, keyword))) => (keyword_score, MatchedText::Keyword(keyword)),
				(None, None) => (other_score?, MatchedText::PathOrTag),
			};
			Some((score, candidate, matched_text))
		})
		.collect();

	// The sort is stable, so equal scores stay in the menu's order
	found.sort_by(|(a, ..), (b, ..)| b.cmp(a));

	// Tracing which characters matched is slower than scoring, so it's done only for the entries found
	found.into_iter().map(|(_, candidate, matched_text)| describe_match(&mut matcher, candidate, matched_text)).collect()
}

/// The result for an entry a search found, with the characters its best match covers in its label and in the keyword it was found by.
fn describe_match(matcher: &mut Matcher, candidate: Candidate, matched_text: MatchedText) -> MenuSearchResult {
	let (label_matches, keyword, keyword_matches) = match matched_text {
		MatchedText::Label => (matched_characters(matcher, candidate.label, 0), None, Vec::new()),
		MatchedText::Keyword(keyword) => (matched_characters(matcher, candidate.label, 0), Some(keyword.to_string()), matched_characters(matcher, keyword, 0)),
		// The label ends the path, so the path's matches after the breadcrumb are in the label
		MatchedText::PathOrTag => (matched_characters(matcher, &candidate.path, candidate.path.len() - candidate.label.len()), None, Vec::new()),
	};

	MenuSearchResult {
		value_path: candidate.value_path,
		keyword,
		label_matches,
		keyword_matches,
	}
}

/// The positions of the characters a search matches in a text, after its byte offset `from_byte`, counted in Unicode code points from there.
/// Empty when the search doesn't match the text.
fn matched_characters(matcher: &mut Matcher, text: &str, from_byte: usize) -> Vec<u32> {
	let Some(found) = matcher.match_one_indices(text, 0) else { return Vec::new() };
	let Some(part) = text.get(from_byte..) else { return Vec::new() };

	// Frizbee gives the byte offsets of the matched characters, every byte of a multibyte one, so each is counted as the character it's in
	let character_starts: Vec<usize> = part.char_indices().map(|(offset, _)| from_byte + offset).collect();
	let mut positions: Vec<u32> = found
		.indices
		.into_iter()
		.map(|offset| offset as usize)
		.filter(|&offset| offset >= from_byte)
		.filter_map(|offset| character_starts.partition_point(|&start| start <= offset).checked_sub(1))
		.map(|position| position as u32)
		.collect();

	// Frizbee lists the offsets backward
	positions.sort_unstable();
	positions.dedup();
	positions
}

/// Gathers every entry of a menu that can be picked, at any depth, in the menu's order.
fn collect_candidates<'a>(sections: &'a MenuListEntrySections, breadcrumb: &mut Vec<&'a str>, value_path: &mut Vec<String>, candidates: &mut Vec<Candidate<'a>>) {
	for entry in sections.iter().flatten() {
		value_path.push(entry.value.clone());

		if entry.children.is_empty() {
			candidates.push(Candidate {
				value_path: value_path.clone(),
				label: &entry.label,
				path: breadcrumb.iter().copied().chain([entry.label.as_str()]).collect::<Vec<_>>().join(" "),
				keywords: &entry.search_keywords,
				tags: &entry.search_tags,
			});
		} else {
			breadcrumb.push(&entry.label);
			collect_candidates(&entry.children, breadcrumb, value_path, candidates);
			breadcrumb.pop();
		}

		value_path.pop();
	}
}

/// Whether a search word or a tag has the form `key:value`, with a key before its colon.
fn is_keyed(text: &str) -> bool {
	text.find(':').is_some_and(|colon| colon > 0)
}

/// Whether every `key:value` word matches a tag with its key, by its value's text, or the tag `key:*` that matches any value.
fn keyed_words_match(keyed: &[(String, String)], tags: &[String]) -> bool {
	keyed.iter().all(|(key, value)| {
		tags.iter().filter(|tag| is_keyed(tag)).filter_map(|tag| tag.split_once(':')).any(|(tag_key, tag_value)| {
			let tag_value = tag_value.to_lowercase();
			tag_key.to_lowercase() == *key && (tag_value == "*" || tag_value.contains(value.as_str()))
		})
	})
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::messages::layout::utility_types::widget_prelude::*;

	fn entry(label: &str) -> MenuListEntry {
		MenuListEntry::new(label).label(label)
	}

	fn submenu(label: &str, children: Vec<MenuListEntry>) -> MenuListEntry {
		entry(label).children(vec![children])
	}

	fn with_keywords(label: &str, keywords: &[&str]) -> MenuListEntry {
		entry(label).search_keywords(keywords.iter().map(|keyword| keyword.to_string()).collect::<Vec<_>>())
	}

	fn found(sections: &MenuListEntrySections, search: &str) -> Vec<String> {
		search_menu_entries(sections, search).into_iter().map(|result| result.value_path.join(" › ")).collect()
	}

	/// The result for the entry a search finds first.
	fn best(sections: &MenuListEntrySections, search: &str) -> MenuSearchResult {
		search_menu_entries(sections, search).into_iter().next().expect("The search should find an entry")
	}

	#[test]
	fn labels_starting_with_the_search_rank_first() {
		let menu = vec![vec![entry("Box Blur"), entry("Blend"), entry("Blur"), entry("Dehaze")]];

		let results = found(&menu, "blur");
		assert_eq!(results.first().map(String::as_str), Some("Blur"), "{results:?}");
		assert!(results.contains(&"Box Blur".to_string()), "{results:?}");
		assert!(!results.contains(&"Dehaze".to_string()), "{results:?}");
	}

	#[test]
	fn typos_are_tolerated_but_rank_below_exact_spellings() {
		let menu = vec![vec![entry("Blue"), entry("Blur"), entry("Sharpen")]];

		// A swapped pair of letters and a wrong letter each count as one typo, which a four-letter word allows
		assert_eq!(found(&menu, "bulr").first().map(String::as_str), Some("Blur"));
		assert_eq!(found(&menu, "blyr").first().map(String::as_str), Some("Blur"));

		// "Blue" is one letter off "blur", so it's found after the entry spelled as typed, despite coming first in the menu
		assert_eq!(found(&menu, "blur"), vec!["Blur", "Blue"]);

		// Words shorter than four letters must be typed as they are
		assert!(found(&menu, "blx").is_empty());
	}

	#[test]
	fn entries_are_found_inside_submenus_but_submenus_are_not_results() {
		let menu = vec![vec![submenu("Raster", vec![submenu("Filter", vec![entry("Blur"), entry("Sharpen")]), entry("Invert")])]];

		assert_eq!(found(&menu, "blur"), vec!["Raster › Filter › Blur"]);
		assert_eq!(found(&menu, "filter blur"), vec!["Raster › Filter › Blur"]);

		let in_raster = found(&menu, "raster");
		assert_eq!(in_raster.len(), 3, "{in_raster:?}");
		assert!(!in_raster.contains(&"Raster".to_string()), "{in_raster:?}");
	}

	#[test]
	fn keyed_words_match_only_tags_with_that_key() {
		let tagged = |label: &str, tags: &[&str]| entry(label).search_tags(tags.iter().map(|tag| tag.to_string()).collect::<Vec<_>>());
		let menu = vec![vec![
			tagged("Add", &["type:Number"]),
			tagged("Passthrough", &["type:*"]),
			tagged("Blur", &["type:Raster"]),
			tagged("Number", &[]),
		]];

		assert_eq!(found(&menu, "type:num"), vec!["Add", "Passthrough"]);
		assert_eq!(found(&menu, "type:num add"), vec!["Add"]);
		assert!(found(&menu, "type:vector").contains(&"Passthrough".to_string()));
	}

	#[test]
	fn plain_tags_find_an_entry_by_another_name() {
		let menu = vec![vec![entry("Merge").search_tags(vec!["Layer".to_string()]), entry("Blur")]];

		assert_eq!(found(&menu, "layer"), vec!["Merge"]);
	}

	#[test]
	fn keywords_find_an_entry_by_another_name() {
		let menu = vec![vec![with_keywords("Merge", &["Layer"]), entry("Blur")]];

		assert_eq!(found(&menu, "layer"), vec!["Merge"]);
		assert_eq!(found(&menu, "lyaer"), vec!["Merge"]);
		assert!(found(&menu, "xyz").is_empty());
	}

	#[test]
	fn a_label_match_outranks_an_equally_good_keyword_match() {
		let menu = vec![vec![with_keywords("Merge", &["Shadow"]), entry("Shadow")]];

		assert_eq!(found(&menu, "shadow"), vec!["Shadow", "Merge"]);
	}

	#[test]
	fn a_keyword_match_outranks_a_breadcrumb_or_tag_match() {
		let menu = vec![vec![
			submenu("Shadow", vec![entry("Blur")]),
			entry("Tagged").search_tags(vec!["Shadow".to_string()]),
			with_keywords("Keyworded", &["Shadow"]),
		]];

		let results = found(&menu, "shadow");
		assert_eq!(results.first().map(String::as_str), Some("Keyworded"), "{results:?}");
		assert_eq!(results.len(), 3, "{results:?}");
	}

	#[test]
	fn an_entry_reports_the_keyword_it_was_found_by_and_the_characters_matched() {
		// The best of an entry's keywords is reported, here the only one matching
		let merge = vec![vec![with_keywords("Merge", &["Layer", "Drop Shadow"])]];
		let result = best(&merge, "shadow");
		assert_eq!(result.keyword.as_deref(), Some("Drop Shadow"));
		assert_eq!(result.keyword_matches, vec![5, 6, 7, 8, 9, 10]);
		assert!(result.label_matches.is_empty());

		// Each word's matches are merged
		assert_eq!(best(&merge, "drop sha").keyword_matches, vec![0, 1, 2, 3, 5, 6, 7]);

		// A label match reports no keyword, with positions counted in characters past the 3-byte "…"
		let import = vec![vec![with_keywords("Import… Image", &["Picture"])]];
		let result = best(&import, "image");
		assert_eq!(result.keyword, None);
		assert_eq!(result.label_matches, vec![8, 9, 10, 11, 12]);
		assert!(result.keyword_matches.is_empty());

		// A multibyte character typed in the search counts as one position
		let cafe = vec![vec![entry("Café Sign")]];
		assert_eq!(best(&cafe, "café").label_matches, vec![0, 1, 2, 3]);

		// Words split between the breadcrumb and the label report the label's part
		let blur = vec![vec![submenu("Filter", vec![entry("Blur")])]];
		let result = best(&blur, "filter blur");
		assert_eq!(result.value_path, vec!["Filter", "Blur"]);
		assert_eq!(result.label_matches, vec![0, 1, 2, 3]);
	}

	#[test]
	fn a_search_matching_nothing_finds_nothing() {
		let menu = vec![vec![entry("Blur"), entry("Sharpen")]];

		assert!(found(&menu, "xyz").is_empty());
	}

	#[test]
	fn submenu_sections_follow_the_value_path() {
		let menu = vec![vec![submenu("Raster", vec![submenu("Filter", vec![entry("Blur")])])]];

		let filter = submenu_sections(&menu, &["Raster".to_string(), "Filter".to_string()]).unwrap();
		assert_eq!(filter[0][0].value, "Blur");
		assert!(submenu_sections(&menu, &["Vector".to_string()]).is_none());
		assert_eq!(submenu_sections(&menu, &[]).map(|sections| sections[0][0].value.as_str()), Some("Raster"));
	}
}
