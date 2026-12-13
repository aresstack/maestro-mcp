package com.aresstack.maestro.mcp.backend;

import com.aresstack.maestro.domain.annotation.AnnotationTool;
import com.aresstack.maestro.domain.annotation.PageAnnotation;
import com.aresstack.maestro.domain.annotation.PageAnnotationLayer;
import com.aresstack.maestro.domain.course.PageBounds;
import com.aresstack.maestro.domain.exercise.AnswerField;
import com.aresstack.maestro.domain.exercise.AnswerFieldEvaluation;
import com.aresstack.maestro.domain.exercise.AnswerVerdict;
import com.aresstack.maestro.domain.exercise.MistakeCategory;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Die roten Korrekturen auf der Buchseite.
 */
class MaestroPageWorkToolsTest {

    private static final AnswerField BLANK =
            new AnswerField("f01", 13, new PageBounds(100, 400, 180, 412), "", "Me llamo ___");

    @Test
    void aCorrectAnswerGetsARedTickBehindIt() {
        PageAnnotationLayer layer = MaestroPageWorkTools.mark(PageAnnotationLayer.empty("course", 13), "e1", BLANK,
                evaluation(AnswerVerdict.CORRECT, ""), 1);

        assertEquals(List.of("korrektur-e1-f01-haken"), ids(layer));
        PageAnnotation tick = layer.annotations().get(0);
        assertEquals(AnnotationTool.INK, tick.tool());
        assertEquals(MaestroPageWorkTools.RED, tick.argbColor());
        assertTrue(tick.points()[4] > BLANK.bounds().right(), "Haken endet rechts über der Antwort");
        assertTrue(tick.points()[5] > BLANK.bounds().top(), "Haken ragt über die Lücke");
    }

    @Test
    void aWrongAnswerIsStruckThroughWithTheCorrectionAbove() {
        PageAnnotationLayer layer = MaestroPageWorkTools.mark(PageAnnotationLayer.empty("course", 13), "e1", BLANK,
                evaluation(AnswerVerdict.INCORRECT, "Marta"), 1);

        assertEquals(List.of("korrektur-e1-f01-strich", "korrektur-e1-f01-text"), ids(layer));
        PageAnnotation text = layer.annotations().get(1);
        assertEquals("Marta", text.text());
        assertEquals(MaestroPageWorkTools.RED, text.argbColor());
        assertTrue(text.bounds().top() - 10 >= BLANK.bounds().top(), "Grundlinie über der Lücke");
        assertTrue(layer.writtenTexts().isEmpty(), "Korrekturen sind keine Notizen des Lernenden");
    }

    @Test
    void aNewCorrectionReplacesTheOldOne() {
        PageAnnotationLayer wrong = MaestroPageWorkTools.mark(PageAnnotationLayer.empty("course", 13), "e1", BLANK,
                evaluation(AnswerVerdict.INCORRECT, "Marta"), 1);

        PageAnnotationLayer right = MaestroPageWorkTools.mark(wrong, "e1", BLANK,
                evaluation(AnswerVerdict.CORRECT, ""), 2);

        assertEquals(List.of("korrektur-e1-f01-haken"), ids(right));
    }

    private static AnswerFieldEvaluation evaluation(AnswerVerdict verdict, String correction) {
        return new AnswerFieldEvaluation("f01", verdict, verdict == AnswerVerdict.CORRECT ? 1 : 0, "", correction,
                verdict == AnswerVerdict.CORRECT ? MistakeCategory.NONE : MistakeCategory.SPELLING);
    }

    private static List<String> ids(PageAnnotationLayer layer) {
        List<String> ids = new ArrayList<String>();
        for (PageAnnotation annotation : layer.annotations()) {
            ids.add(annotation.id());
        }
        return ids;
    }
}
