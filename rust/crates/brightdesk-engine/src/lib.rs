use napi::{Error, Result};
use napi_derive::napi;

const MAX_IMPORT_BYTES: usize = 50 * 1024 * 1024;
const MAX_CELLS: usize = 250_000;

fn invalid(message: &str) -> Error {
    Error::from_reason(message.to_owned())
}

fn push_cell(row: &mut Vec<String>, cell: &mut Vec<u8>, cell_count: &mut usize) -> Result<()> {
    *cell_count += 1;
    if *cell_count > MAX_CELLS {
        return Err(invalid(
            "The imported spreadsheet exceeds the 250,000-cell limit.",
        ));
    }
    let bytes = std::mem::take(cell);
    let value = String::from_utf8(bytes)
        .map_err(|_| invalid("This delimited file is not valid UTF-8 text."))?;
    row.push(value);
    Ok(())
}

fn parse_delimited_bytes(input: &[u8], delimiter: u8) -> Result<Vec<Vec<String>>> {
    let mut rows = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut cell: Vec<u8> = Vec::new();
    let mut quoted = false;
    let mut quote_closed = false;
    let mut field_started = false;
    let mut cell_count = 0usize;
    let mut index = 0usize;

    while index < input.len() {
        let byte = input[index];
        let is_newline = byte == b'\n' || byte == b'\r';

        if quoted {
            if byte == b'"' {
                if input.get(index + 1) == Some(&b'"') {
                    cell.push(b'"');
                    index += 1;
                } else {
                    quoted = false;
                    quote_closed = true;
                }
            } else {
                cell.push(byte);
            }
            index += 1;
            continue;
        }

        if quote_closed {
            if byte == delimiter {
                push_cell(&mut row, &mut cell, &mut cell_count)?;
                quote_closed = false;
                field_started = false;
                index += 1;
                continue;
            }
            if is_newline {
                if byte == b'\r' && input.get(index + 1) == Some(&b'\n') {
                    index += 1;
                }
                push_cell(&mut row, &mut cell, &mut cell_count)?;
                rows.push(std::mem::take(&mut row));
                quote_closed = false;
                field_started = false;
                index += 1;
                continue;
            }
            return Err(invalid(
                "This delimited file contains invalid quotation marks.",
            ));
        }

        if byte == b'"' {
            if field_started {
                return Err(invalid(
                    "This delimited file contains invalid quotation marks.",
                ));
            }
            quoted = true;
            field_started = true;
        } else if byte == delimiter {
            push_cell(&mut row, &mut cell, &mut cell_count)?;
            field_started = false;
        } else if is_newline {
            if byte == b'\r' && input.get(index + 1) == Some(&b'\n') {
                index += 1;
            }
            push_cell(&mut row, &mut cell, &mut cell_count)?;
            rows.push(std::mem::take(&mut row));
            field_started = false;
        } else {
            cell.push(byte);
            field_started = true;
        }
        index += 1;
    }

    if quoted {
        return Err(invalid(
            "This delimited file contains invalid quotation marks.",
        ));
    }

    if field_started || !row.is_empty() {
        push_cell(&mut row, &mut cell, &mut cell_count)?;
        rows.push(row);
    }

    Ok(rows)
}

#[napi(js_name = "engineInfo")]
pub fn engine_info() -> String {
    format!(
        "Brightdesk Sheets Rust CSV Engine {}",
        env!("CARGO_PKG_VERSION")
    )
}

#[napi(js_name = "parseDelimited")]
pub fn parse_delimited(text: String, delimiter: String) -> Result<Vec<Vec<String>>> {
    if text.len() > MAX_IMPORT_BYTES {
        return Err(invalid("This file is over the 50 MB import limit."));
    }
    let delimiter_bytes = delimiter.as_bytes();
    if delimiter_bytes.len() != 1 || !matches!(delimiter_bytes[0], b',' | b'\t') {
        return Err(invalid("The delimited-file separator is not supported."));
    }
    parse_delimited_bytes(text.as_bytes(), delimiter_bytes[0])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_csv_quotes_crlf_and_unicode() {
        let source = "Name,Note\r\nAlex,\"hello, world\"\r\nSam,\"said \"\"hi\"\"\"\r\nZoë,🦀";
        let rows = parse_delimited_bytes(source.as_bytes(), b',').unwrap();
        assert_eq!(
            rows,
            vec![
                vec!["Name".to_owned(), "Note".to_owned()],
                vec!["Alex".to_owned(), "hello, world".to_owned()],
                vec!["Sam".to_owned(), "said \"hi\"".to_owned()],
                vec!["Zoë".to_owned(), "🦀".to_owned()],
            ]
        );
    }

    #[test]
    fn preserves_quoted_tabs_and_embedded_newlines() {
        let source = "A\tB\r\n1\t\"two\tlines\r\ninside\"";
        let rows = parse_delimited_bytes(source.as_bytes(), b'\t').unwrap();
        assert_eq!(
            rows,
            vec![
                vec!["A".to_owned(), "B".to_owned()],
                vec!["1".to_owned(), "two\tlines\r\ninside".to_owned()],
            ]
        );
    }

    #[test]
    fn handles_empty_input_and_trailing_delimiters() {
        assert!(parse_delimited_bytes(b"", b',').unwrap().is_empty());
        assert_eq!(
            parse_delimited_bytes(b"A,B,\n", b',').unwrap(),
            vec![vec!["A".to_owned(), "B".to_owned(), "".to_owned()]]
        );
        assert_eq!(
            parse_delimited_bytes(b",", b',').unwrap(),
            vec![vec!["".to_owned(), "".to_owned()]]
        );
    }

    #[test]
    fn rejects_malformed_quoting() {
        for source in [b"\"open".as_slice(), b"a\"b", b"\"a\"x", b"\"a\" "] {
            assert!(parse_delimited_bytes(source, b',').is_err());
        }
    }

    #[test]
    fn enforces_the_existing_cell_limit() {
        let source = vec![b','; MAX_CELLS];
        let error = parse_delimited_bytes(&source, b',').unwrap_err();
        assert!(error.reason.contains("250,000-cell limit"));
    }
}
