"""Run: python -m unittest discover -s test/tool"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tool"))
from build_tasks_folder import DEFAULT_ONLY, map_paths  # noqa: E402

PC = "./Programming Content/"


def targets(*paths):
    return {rel: src for src, rel in map_paths(paths, DEFAULT_ONLY)}


class MapPathsTest(unittest.TestCase):
    def test_robotics_tasks_are_saved_as_robot(self):
        src = PC + "Robotics/Level 10/Tasks/Session 2.pdf"
        self.assertEqual(targets(src), {"Robot/L10/Session 2 - Task.pdf": src})

    def test_robot_low_deck_names_with_odd_spaces(self):
        src = PC + "Robot Low/Level3 Session2 .pdf"
        self.assertEqual(targets(src), {"Robot Low/L3/Session 2 - Summary.pdf": src})

    def test_answers_and_teacher_files_are_skipped(self):
        self.assertEqual(targets(
            PC + "Robotics/Level 8/Tasks/Session 2 answer.pdf",
            PC + "Robotics/Level 5/Solutions/Session 1.pdf",
            PC + "Robotics/Level 5/Teacher sheet.pdf",
            PC + "Robot Low/Solutions/Level 1/Session 1.pdf",
        ), {})

    def test_real_summary_wins_over_slides(self):
        folder = PC + "Python/L1 - Python Basic/"
        summary = folder + "Session 1 - Summary.pdf"
        self.assertEqual(targets(folder + "Session 1 - Slides.pdf", summary),
                         {"Python/L1 - Python Basic/Session 1 - Summary.pdf": summary})

    def test_parent_pdf_wins_over_robotics_deck(self):
        parent = PC + "Robotics/Level 8/Parent PDFs/Session 1.pdf"
        self.assertEqual(targets(PC + "Robotics/Level 8/Session 1.pdf", parent),
                         {"Robot/L8/Session 1 - Summary.pdf": parent})

    def test_written_summary_wins_over_robotics_deck(self):
        folder = PC + "Robotics/Level 3/"
        summary = folder + "Session 1 - Summary.pdf"
        self.assertEqual(targets(folder + "Session 1.pdf", summary),
                         {"Robot/L3/Session 1 - Summary.pdf": summary})

    def test_written_summary_wins_over_robot_low_deck(self):
        summary = PC + "Robot Low/Summaries/Level 3/Session 2 - Summary.pdf"
        self.assertEqual(targets(PC + "Robot Low/Level3 Session2 .pdf", summary),
                         {"Robot Low/L3/Session 2 - Summary.pdf": summary})

    def test_slides_are_the_summary_when_there_is_no_other(self):
        src = PC + "Python/L4 - X/Session 1 - Slides.pdf"
        self.assertEqual(targets(src), {"Python/L4 - X/Session 1 - Summary.pdf": src})

    def test_two_equal_sources_still_fail(self):
        with self.assertRaises(SystemExit):
            targets(PC + "A/Python/L1/Session 1 - Task.pdf", PC + "B/Python/L1/Session 1 - Task.pdf")


if __name__ == "__main__":
    unittest.main()
