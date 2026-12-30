//! Reads one PDF the way an attachment is read and prints what came back.
//! The release gate runs it with the release profile: a PDF that makes the reader panic must be
//! refused with a reason and the program must go on, not end.

fn main() {
    let path = std::env::args().nth(1).expect("usage: read_pdf <file>");
    let bytes = std::fs::read(path).expect("the file can be read");
    match my_gpt_desktop_lib::read_pdf(&bytes) {
        Ok(text) => println!("read: {} bytes of text", text.text.len()),
        Err(reason) => println!("refused: {reason}"),
    }
    println!("the program goes on");
}
