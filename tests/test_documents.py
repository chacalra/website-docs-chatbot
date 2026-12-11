from chatbot.documents import PASSAGE, read_folder


def test_reads_the_four_kinds_of_document(settings):
    passages, problems = read_folder(settings().documents)
    assert problems == []
    found = {p.document: p for p in passages}
    assert set(found) == {
        "care-guide.md",
        "class-guide.pdf",
        "delivery-and-returns.docx",
        "gift-cards-and-groups.md",
        "visiting-us.txt",
    }


def test_each_passage_knows_where_it_comes_from(settings):
    passages, _ = read_folder(settings().documents)
    by_text = lambda words: next(p for p in passages if words in p.text)
    cancel = by_text("up to 48 hours")
    assert (cancel.document, cancel.page, cancel.section) == ("class-guide.pdf", 2, "Cancelling or moving a class")
    course = by_text("costs $240. It meets once a week, on Tuesday")  # the line ends at "on"
    assert course.section == "Six week course"
    express = by_text("Express delivery")  # it is in a table
    assert (express.document, express.section) == ("delivery-and-returns.docx", "Delivery times and prices")
    assert by_text("gold rim").section == "Dishwasher and microwave"
    assert by_text("Mill Street").section == "Parking"


def test_long_texts_are_cut_and_nothing_is_lost(tmp_path):
    text = " ".join(f"Sentence number {i} is here." for i in range(300)) + " " + "x" * 2000
    (tmp_path / "long.txt").write_text(text)
    passages, _ = read_folder(tmp_path)
    assert max(len(p.text) for p in passages) <= PASSAGE
    assert "".join("".join(p.text.split()) for p in passages) == "".join(text.split())


def test_files_that_cannot_be_read_are_reported_and_do_not_stop_the_rest(tmp_path):
    from pypdf import PdfWriter

    (tmp_path / "broken.pdf").write_bytes(b"this is not a PDF")
    (tmp_path / "photo.jpg").write_bytes(b"...")
    (tmp_path / "good.txt").write_text("Hello there")
    scan = PdfWriter()
    scan.add_blank_page(100, 100)
    scan.write(tmp_path / "scan.pdf")
    passages, problems = read_folder(tmp_path)
    assert [p.text for p in passages] == ["Hello there"]
    assert [p.split(":")[0] for p in problems] == ["broken.pdf", "photo.jpg", "scan.pdf"]
    assert "scan" in problems[2]
