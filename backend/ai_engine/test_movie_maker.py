import unittest

from movie_maker import make_filter_graph


class MovieMakerFilterGraphTests(unittest.TestCase):
    def test_licensed_music_does_not_create_unmapped_source_audio(self):
        graph = make_filter_graph(
            count=2,
            segment_duration=30.35,
            transition=0.35,
            width=320,
            height=180,
            has_audio=True,
            audio_mode="licensed-music",
            music_index=2,
            target=60,
        )

        self.assertNotIn("acrossfade", graph)
        self.assertIn("[2:a:0]", graph)
        self.assertNotIn("[0:a:0]", graph)

    def test_original_audio_is_crossfaded_with_video_segments(self):
        graph = make_filter_graph(
            count=2,
            segment_duration=30.35,
            transition=0.35,
            width=320,
            height=180,
            has_audio=True,
            audio_mode="original",
            music_index=2,
            target=60,
        )

        self.assertIn("acrossfade", graph)
        self.assertIn("[0:a:0]", graph)
        self.assertIn("[1:a:0]", graph)


if __name__ == "__main__":
    unittest.main()
